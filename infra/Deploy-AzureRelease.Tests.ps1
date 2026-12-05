BeforeAll {
    $deployScript = Join-Path $PSScriptRoot 'Deploy-AzureRelease.ps1'
    function az {
        param($Group, $Action, $Operation)
        throw 'Azure CLI must be mocked in deployment tests.'
    }
}

AfterAll {
    Remove-Variable -Name deploymentTest -Scope Global -ErrorAction SilentlyContinue
}

Describe 'Deploy-AzureRelease' {
    BeforeEach {
        $global:deploymentTest = @{
            State = 'Stopped'
            FailStart = $false
            FailConfigure = $false
            ClockCalls = 0
            HealthStates = @()
            ConfiguredImage = $null
            ConfigPath = $null
        }

        Mock az {
            $global:LASTEXITCODE = 0
            switch ("$Group $Action") {
                'account show' { '{"name":"test","id":"test-subscription"}' }
                'acr list' { '{"name":"testregistry","loginServer":"testregistry.azurecr.io"}' }
                'webapp show' { 'test-app' }
                'acr manifest' { 'sha256:test' }
                'webapp config' {
                    if ($Operation -eq 'container') {
                        throw 'Deployment must not discover registry-admin credentials.'
                    }
                    if ($Operation -eq 'set') {
                        $configIndex = [array]::IndexOf($args, '--generic-configurations')
                        if ($configIndex -lt 0) {
                            throw 'The immutable image must be configured through JSON.'
                        }
                        $configPath = $args[$configIndex + 1].Substring(1)
                        $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
                        $global:deploymentTest.ConfiguredImage = $config.linuxFxVersion
                        $global:deploymentTest.ConfigPath = $configPath
                        if ($global:deploymentTest.FailConfigure) {
                            $global:LASTEXITCODE = 1
                        }
                    }
                }
                'webapp log' { }
                'webapp restart' { }
                'webapp start' {
                    if ($global:deploymentTest.FailStart) {
                        $global:LASTEXITCODE = 1
                    } else {
                        $global:deploymentTest.State = 'Running'
                    }
                }
                default { throw "Unexpected Azure command: $Group $Action" }
            }
        }
        Mock Start-Sleep { }
        Mock Get-Date {
            $global:deploymentTest.ClockCalls++
            $now = [datetime] '2026-01-01T00:00:00Z'
            if ($global:deploymentTest.ClockCalls -gt 1) {
                return $now.AddMinutes(6)
            }
            return $now
        }
        Mock Invoke-WebRequest {
            $global:deploymentTest.HealthStates += $global:deploymentTest.State
            if ($global:deploymentTest.State -ne 'Running') {
                throw 'The stopped app cannot serve its health endpoint.'
            }
            return @{ StatusCode = 200 }
        }
    }

    It 'brings a stopped app online before checking health' {
        & $deployScript -Version '1.2.3' -WebAppName 'test-app'

        $global:deploymentTest.State | Should -Be 'Running'
        $global:deploymentTest.HealthStates.Count | Should -Be 1
        $global:deploymentTest.HealthStates[0] | Should -Be 'Running'
    }

    It 'successfully redeploys an already running app' {
        $global:deploymentTest.State = 'Running'

        & $deployScript -Version '1.2.3' -WebAppName 'test-app'

        $global:deploymentTest.State | Should -Be 'Running'
        $global:deploymentTest.HealthStates.Count | Should -Be 1
    }

    It 'pins the immutable image without registry-admin credential discovery' {
        & $deployScript -Version '1.2.3' -WebAppName 'test-app'

        $global:deploymentTest.ConfiguredImage |
            Should -Be 'DOCKER|testregistry.azurecr.io/storyteller-cards@sha256:test'
        Test-Path -LiteralPath $global:deploymentTest.ConfigPath | Should -BeFalse
    }

    It 'cleans up the request file when image configuration fails' {
        $global:deploymentTest.FailConfigure = $true

        { & $deployScript -Version '1.2.3' -WebAppName 'test-app' } |
            Should -Throw -ExpectedMessage "Unable to configure App Service for release '1.2.3'."
        Test-Path -LiteralPath $global:deploymentTest.ConfigPath | Should -BeFalse
        Should -Invoke Invoke-WebRequest -Times 0 -Exactly
    }

    It 'fails immediately when the app cannot be started' {
        $global:deploymentTest.FailStart = $true

        { & $deployScript -Version '1.2.3' -WebAppName 'test-app' } |
            Should -Throw -ExpectedMessage 'Unable to start App Service.'
        Should -Invoke Invoke-WebRequest -Times 0 -Exactly
    }
}
