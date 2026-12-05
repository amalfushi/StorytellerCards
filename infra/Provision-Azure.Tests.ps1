BeforeAll {
    $provisionScript = Join-Path $PSScriptRoot 'Provision-Azure.ps1'
    function az {
        param($Group, $Action, $Operation)
        throw 'Azure CLI must be mocked in provisioning tests.'
    }
}

AfterAll {
    Remove-Variable -Name provisionTest -Scope Global -ErrorAction SilentlyContinue
}

Describe 'Provision-Azure hostname selection' {
    BeforeEach {
        $global:provisionTest = @{
            Arguments = @()
            PrincipalId = $null
            Roles = @()
            FailIdentityLookup = $false
            RegistryId = '/subscriptions/test-subscription/resourceGroups/storytellercards-rg/providers/Microsoft.ContainerRegistry/registries/testregistry'
        }
        Mock az {
            $global:LASTEXITCODE = 0
            switch ("$Group $Action") {
                'account show' { '{"name":"test","id":"test-subscription"}' }
                'webapp list' {
                    if ($global:provisionTest.FailIdentityLookup) {
                        $global:LASTEXITCODE = 1
                    } else {
                        $global:provisionTest.PrincipalId
                    }
                }
                'acr list' { $global:provisionTest.RegistryId }
                'role assignment' { ConvertTo-Json -InputObject $global:provisionTest.Roles -Depth 4 }
                'deployment sub' {
                    if ($Operation -ne 'what-if') {
                        throw 'Provisioning tests must only preview deployments.'
                    }
                    $global:provisionTest.Arguments = @($args)
                }
                default { throw "Unexpected Azure command: $Group $Action" }
            }
        }
    }

    It 'passes <ExpectedName> to Bicep for <Scenario>' -ForEach @(
        @{ Scenario = 'default provisioning'; Options = @{}; ExpectedName = 'storytellercards' }
        @{ Scenario = 'a custom prefix'; Options = @{ NamePrefix = 'another-project' }; ExpectedName = 'another-project' }
        @{ Scenario = 'an explicit hostname'; Options = @{ WebAppName = 'another-friendly-name' }; ExpectedName = 'another-friendly-name' }
    ) {
        & $provisionScript @Options -AccessPassword 'provisioning-test-not-a-secret' -WhatIf

        $global:provisionTest.Arguments | Should -Contain "webAppName=$ExpectedName"
    }

    It 'preserves an existing equivalent grant instead of creating a duplicate' {
        $global:provisionTest.PrincipalId = 'current-principal'
        $global:provisionTest.Roles = @(@{
            name = 'existing-assignment'
            principalId = 'current-principal'
            roleDefinitionId = '/subscriptions/test-subscription/providers/Microsoft.Authorization/roleDefinitions/7f951dda-4ed3-4680-a7ca-43fe172d538d'
            scope = $global:provisionTest.RegistryId
        })

        & $provisionScript -AccessPassword 'provisioning-test-not-a-secret' -WhatIf

        $global:provisionTest.Arguments | Should -Contain 'acrPullRoleAssignmentName=existing-assignment'
    }

    It 'does not reuse a grant belonging to a deleted identity' {
        $global:provisionTest.PrincipalId = 'replacement-principal'
        $global:provisionTest.Roles = @(@{
            name = 'stale-assignment'
            principalId = 'deleted-principal'
            roleDefinitionId = '/subscriptions/test-subscription/providers/Microsoft.Authorization/roleDefinitions/7f951dda-4ed3-4680-a7ca-43fe172d538d'
            scope = $global:provisionTest.RegistryId
        })

        & $provisionScript -AccessPassword 'provisioning-test-not-a-secret' -WhatIf

        @($global:provisionTest.Arguments | Where-Object { $_ -like 'acrPullRoleAssignmentName=*' }) |
            Should -BeNullOrEmpty
    }

    It 'stops before deployment if existing identity discovery fails' {
        $global:provisionTest.FailIdentityLookup = $true

        { & $provisionScript -AccessPassword 'provisioning-test-not-a-secret' -WhatIf } |
            Should -Throw -ExpectedMessage 'Unable to inspect the existing App Service identity.'
        $global:provisionTest.Arguments | Should -BeNullOrEmpty
    }
}
