const core = require("@actions/core")
const github = require("@actions/github")
const { logWarning } = require("./utils/logger")

const SEVERITIES = ["critical", "high", "medium", "low", "info"]
const DEFAULT_PMD_VERSION = "7.0.0"
// Plain release numbers only (e.g. 7.0.0, 7.28.0, 7.0.0-rc4): the value is put into a download URL
const PMD_VERSION_PATTERN = /^\d+\.\d+\.\d+(-rc\d+)?$/

/**
 * Reads a non-negative integer input. Empty = default; an explicit 0 stays 0
 * (the old `parseInt(x) || default` turned 0 into the default).
 * @param {string} name - Input name
 * @param {number} defaultValue - Value used when the input is empty or invalid
 * @returns {number} Parsed value
 */
function parseIntInput(name, defaultValue) {
  const raw = (core.getInput(name) || "").trim()
  if (raw === "") return defaultValue
  const value = Number.parseInt(raw, 10)
  if (Number.isNaN(value) || value < 0) {
    logWarning(`Invalid value "${raw}" for ${name}, using ${defaultValue}`)
    return defaultValue
  }
  return value
}

/**
 * Parses the nonBlockingSeverities input ("low,info") into a list of known severities
 * @param {string} value - Raw input value
 * @returns {Array<string>} Known severities, lower-case, no duplicates
 */
function parseNonBlockingSeverities(value) {
  const result = []
  for (const raw of (value || "").split(",")) {
    const severity = raw.trim().toLowerCase()
    if (!severity) continue
    if (!SEVERITIES.includes(severity)) {
      logWarning(`Ignoring unknown severity "${raw.trim()}" in nonBlockingSeverities (allowed: ${SEVERITIES.join(", ")})`)
      continue
    }
    if (!result.includes(severity)) result.push(severity)
  }
  return result
}

/**
 * Validates the pmdVersion input
 * @param {string} value - Raw input value
 * @returns {string} PMD version to install
 */
function parsePmdVersion(value) {
  const version = (value || "").trim() || DEFAULT_PMD_VERSION
  if (!PMD_VERSION_PATTERN.test(version)) {
    throw new Error(`Invalid pmdVersion "${version}" (expected a release number like 7.0.0 or 7.28.0)`)
  }
  return version
}

/**
 * Loads and parses all configuration from GitHub Action inputs
 * @returns {Object} Configuration object with all parsed inputs
 */
function loadConfig() {
  try {
    // Get inputs
    const token = core.getInput("github-token")
    const sourcePath = core.getInput("sourcePath")
    const fileTypesConfig = JSON.parse(core.getInput("file-types-config"))
    const checkName = core.getInput("check-name")

    // Get new inputs
    const scanChangedFilesOnly = core.getInput("scanChangedFilesOnly") === "true"
    const enableScanCache = core.getInput("enableScanCache") === "true"
    const outputFormats = core
      .getInput("outputFormats")
      .split(",")
      .map((format) => format.trim())
    const maxCriticalViolations = parseIntInput("maxCriticalViolations", 0)
    const maxMediumViolations = parseIntInput("maxMediumViolations", 10)
    const previousViolationsFile = core.getInput("previousViolationsFile")
    const failOnQualityIssues = core.getInput("failOnQualityIssues") === "true"

    // Get new file-specific inputs
    const strictNewFiles = core.getInput("strictNewFiles") === "true"
    const maxViolationsForModifiedFiles = parseIntInput("maxViolationsForModifiedFiles", 10)
    const maxCriticalViolationsForModifiedFiles = parseIntInput("maxCriticalViolationsForModifiedFiles", 0)

    // Severities that are reported but never fail the check (advisory), and the PMD version to install
    const nonBlockingSeverities = parseNonBlockingSeverities(core.getInput("nonBlockingSeverities"))
    const pmdVersion = parsePmdVersion(core.getInput("pmdVersion"))

    // Determine if we're in a pull request
    const isPullRequest =
      github.context.eventName === "pull_request" || github.context.eventName === "pull_request_target"

    // Create configuration object
    return {
      token,
      sourcePath,
      fileTypesConfig,
      checkName,
      scanChangedFilesOnly,
      enableScanCache,
      outputFormats,
      maxCriticalViolations,
      maxMediumViolations,
      previousViolationsFile,
      failOnQualityIssues,
      isPullRequest,
      strictNewFiles,
      maxViolationsForModifiedFiles,
      maxCriticalViolationsForModifiedFiles,
      nonBlockingSeverities,
      pmdVersion,
    }
  } catch (error) {
    throw new Error(`Failed to load configuration: ${error.message}`)
  }
}

module.exports = {
  loadConfig,
  parseIntInput,
  parseNonBlockingSeverities,
  parsePmdVersion,
  SEVERITIES,
  DEFAULT_PMD_VERSION,
}
