Feature: Build, scan and publish multi-arch image to GHCR with SBOM and provenance

  @AC-DOCKER-PUBLISH-01 @suite:tooling
  Scenario: Publish only on release tags
    Given the workflow file
    When a test parses its triggers
    Then the publish job runs only for tags matching v[0-9]+.[0-9]+.[0-9]+

  @AC-DOCKER-PUBLISH-02 @suite:tooling
  Scenario: Tag must match package version
    Given tag v0.0.15 and package version 0.0.5
    When the workflow's version guard step runs
    Then it fails with tag v0.0.15 does not match package 0.0.5

  @AC-DOCKER-PUBLISH-03 @suite:tooling
  Scenario: Both architectures
    Given a published release
    When docker manifest inspect runs
    Then it lists linux/amd64 and linux/arm64

  @AC-DOCKER-PUBLISH-04 @suite:tooling
  Scenario: Smoke test gates push
    Given the image built for amd64
    When the smoke step starts it and requests /
    Then a non-200 response stops the job before push

  @AC-DOCKER-PUBLISH-05 @suite:tooling
  Scenario: Critical vulnerabilities block release
    Given a scan report containing a CRITICAL finding
    When the scan gate evaluates it
    Then the job fails and nothing is pushed

  @AC-DOCKER-PUBLISH-06 @suite:tooling
  Scenario: Attestations present
    Given a published release
    When the attestation is queried for the image digest
    Then an SBOM and a SLSA provenance attestation exist
