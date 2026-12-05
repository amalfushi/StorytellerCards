<#
.SYNOPSIS
Deploys or rolls back Storyteller Cards to an exact release version.

.DESCRIPTION
Resolves the requested ACR version tag to its immutable digest, configures App
Service to run that digest, records the deployed version and digest, enables
container logging, restarts and starts the app, and waits for the health endpoint.
Passing an older retained version performs a rollback without rebuilding it.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^\d+\.\d+\.\d+(-[0-9A-Za-z][0-9A-Za-z.-]*)?$')]
    [string] $Version,
    [string] $SubscriptionId,
    [ValidatePattern('^[a-z][a-z0-9-]{2,23}$')]
    [string] $NamePrefix = 'storytellercards',
    [ValidatePattern('^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$')]
    [string] $WebAppName
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    throw 'Azure CLI is required.'
}

if ($SubscriptionId) {
    & az account set --subscription $SubscriptionId
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to select Azure subscription '$SubscriptionId'."
    }
}

$account = (& az account show --output json) | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) {
    throw 'Azure CLI is not signed in. Run az login, then retry.'
}

$resourceGroupName = "$NamePrefix-rg"
$registry = (& az acr list `
    --resource-group $resourceGroupName `
    --query '[0].{name:name,loginServer:loginServer}' `
    --output json) | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $registry.name) {
    throw "No Azure Container Registry was found in resource group '$resourceGroupName'."
}

# Explicit targeting prevents a release from reaching the wrong app when a
# resource group temporarily contains both the current and replacement apps.
if ($WebAppName) {
    $resolvedWebAppName = & az webapp show `
        --resource-group $resourceGroupName `
        --name $WebAppName `
        --query name `
        --output tsv
    if ($LASTEXITCODE -ne 0 -or -not $resolvedWebAppName) {
        throw "Web app '$WebAppName' was not found in resource group '$resourceGroupName'."
    }
} else {
    $webAppNames = @(
        (& az webapp list `
            --resource-group $resourceGroupName `
            --query '[].name' `
            --output json) | ConvertFrom-Json
    )
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to list Azure Web Apps in resource group '$resourceGroupName'."
    }
    if ($webAppNames.Count -eq 0) {
        throw "No Azure Web App was found in resource group '$resourceGroupName'."
    }
    if ($webAppNames.Count -gt 1) {
        throw "Multiple Azure Web Apps were found in resource group '$resourceGroupName'. Specify -WebAppName."
    }
    $resolvedWebAppName = $webAppNames[0]
}
$resolvedWebAppName = $resolvedWebAppName.Trim()

$repository = 'storyteller-cards'
$releaseImage = "${repository}:$Version"
$digest = & az acr manifest show-metadata `
    --registry $registry.name `
    --name $releaseImage `
    --query digest `
    --output tsv
if ($LASTEXITCODE -ne 0 -or -not $digest) {
    throw "Release '$Version' does not exist in registry '$($registry.name)'. Build it first."
}
$digest = $digest.Trim()

$immutableImage = "$($registry.loginServer)/${repository}@$digest"
$webAppUrl = "https://$resolvedWebAppName.azurewebsites.net"

Write-Host "Subscription: $($account.name) ($($account.id))"
Write-Host "Release:      $Version"
Write-Host "Digest:       $digest"
Write-Host "Web app:      $resolvedWebAppName"
Write-Host ''
Write-Host 'Configuring App Service with the immutable release image...'

# Preserve managed identity without the container command's registry-admin
# credential discovery. A JSON file also keeps the pipe out of Windows cmd.exe.
$siteConfigPath = [System.IO.Path]::GetTempFileName()
try {
    $siteConfig = @{ linuxFxVersion = "DOCKER|$immutableImage" } | ConvertTo-Json
    [System.IO.File]::WriteAllText($siteConfigPath, $siteConfig, [System.Text.UTF8Encoding]::new($false))
    & az webapp config set `
        --resource-group $resourceGroupName `
        --name $resolvedWebAppName `
        --generic-configurations "@$siteConfigPath" `
        --output none
    if ($LASTEXITCODE -ne 0) {
        throw "Unable to configure App Service for release '$Version'."
    }
} finally {
    Remove-Item -LiteralPath $siteConfigPath -Force
}

& az webapp config appsettings set `
    --resource-group $resourceGroupName `
    --name $resolvedWebAppName `
    --settings "APP_VERSION=$Version" "APP_IMAGE_DIGEST=$digest" `
    --output none
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to record the deployed application version.'
}

& az webapp log config `
    --resource-group $resourceGroupName `
    --name $resolvedWebAppName `
    --docker-container-logging filesystem `
    --output none
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to enable App Service container logging.'
}

& az webapp restart `
    --resource-group $resourceGroupName `
    --name $resolvedWebAppName `
    --output none
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to restart App Service.'
}

& az webapp start `
    --resource-group $resourceGroupName `
    --name $resolvedWebAppName `
    --output none
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to start App Service.'
}

$healthUrl = "$webAppUrl/health"
$deadline = (Get-Date).AddMinutes(5)
do {
    Start-Sleep -Seconds 10
    try {
        $health = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 15
        if ($health.StatusCode -eq 200) {
            Write-Host ''
            Write-Host 'Release deployment complete.'
            Write-Host "Version: $Version"
            Write-Host "Digest:  $digest"
            Write-Host "URL:     $webAppUrl"
            return
        }
    } catch {
        Write-Verbose "Waiting for container startup: $($_.Exception.Message)"
    }
} while ((Get-Date) -lt $deadline)

throw "Release '$Version' did not become healthy within five minutes. Inspect logs with: az webapp log tail --resource-group $resourceGroupName --name $resolvedWebAppName"
