#!/usr/bin/env pwsh

$ErrorActionPreference = 'Stop'

function Invoke-Npm {
	param(
		[Parameter(Mandatory = $true)]
		[string[]]$Arguments
	)

	Write-Host "> npm $($Arguments -join ' ')"
	& npm @Arguments
	if ($LASTEXITCODE -ne 0) {
		throw "npm $($Arguments -join ' ') failed with exit code $LASTEXITCODE."
	}
}

$repoRoot = $PSScriptRoot
Push-Location $repoRoot
try {
	Invoke-Npm -Arguments @('ci')
	Invoke-Npm -Arguments @('run', 'lint')
	Invoke-Npm -Arguments @('run', 'typecheck')
	Invoke-Npm -Arguments @('run', 'test:unit')
	Invoke-Npm -Arguments @('run', 'build')
}
finally {
	Pop-Location
}
