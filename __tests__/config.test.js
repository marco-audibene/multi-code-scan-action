const core = require("@actions/core")
const github = require("@actions/github")
const { loadConfig, parseNonBlockingSeverities, parsePmdVersion } = require("../src/config")

// Mock @actions/core
jest.mock("@actions/core", () => ({
  getInput: jest.fn(),
}))

// Mock the logger (warnings for ignored severities)
jest.mock("../src/utils/logger", () => ({
  logWarning: jest.fn(),
}))

// Mock @actions/github
jest.mock("@actions/github", () => ({
  context: {
    eventName: "pull_request",
    payload: {
      pull_request: {
        number: 123,
      },
    },
  },
}))

describe("config", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("loadConfig", () => {
    it("should load and parse all configuration from GitHub Action inputs", () => {
      // Mock input values
      core.getInput.mockImplementation((name) => {
        const inputs = {
          "github-token": "mock-token",
          sourcePath: "src/",
          "file-types-config": JSON.stringify([
            {
              name: "JavaScript",
              sourcePath: "src/",
              fileExtensions: [".js"],
              analyzer: "eslint",
            },
          ]),
          "check-name": "Code Quality Check",
          scanChangedFilesOnly: "true",
          enableScanCache: "true",
          outputFormats: "github,json",
          maxCriticalViolations: "0",
          maxMediumViolations: "10",
          previousViolationsFile: "",
          failOnQualityIssues: "true",
          strictNewFiles: "true",
          maxViolationsForModifiedFiles: "10",
          maxCriticalViolationsForModifiedFiles: "0",
        }
        return inputs[name] || ""
      })

      // Call the function
      const config = loadConfig()

      // Verify the result
      expect(config).toEqual({
        token: "mock-token",
        sourcePath: "src/",
        fileTypesConfig: [
          {
            name: "JavaScript",
            sourcePath: "src/",
            fileExtensions: [".js"],
            analyzer: "eslint",
          },
        ],
        checkName: "Code Quality Check",
        scanChangedFilesOnly: true,
        enableScanCache: true,
        outputFormats: ["github", "json"],
        maxCriticalViolations: 0,
        maxMediumViolations: 10,
        previousViolationsFile: "",
        failOnQualityIssues: true,
        isPullRequest: true,
        strictNewFiles: true,
        maxViolationsForModifiedFiles: 10,
        maxCriticalViolationsForModifiedFiles: 0,
        nonBlockingSeverities: [],
        pmdVersion: "7.0.0",
      })

      // Verify core.getInput was called for each input
      expect(core.getInput).toHaveBeenCalledWith("github-token")
      expect(core.getInput).toHaveBeenCalledWith("sourcePath")
      expect(core.getInput).toHaveBeenCalledWith("file-types-config")
      expect(core.getInput).toHaveBeenCalledWith("check-name")
      expect(core.getInput).toHaveBeenCalledWith("scanChangedFilesOnly")
      expect(core.getInput).toHaveBeenCalledWith("enableScanCache")
      expect(core.getInput).toHaveBeenCalledWith("outputFormats")
      expect(core.getInput).toHaveBeenCalledWith("maxCriticalViolations")
      expect(core.getInput).toHaveBeenCalledWith("maxMediumViolations")
      expect(core.getInput).toHaveBeenCalledWith("previousViolationsFile")
      expect(core.getInput).toHaveBeenCalledWith("failOnQualityIssues")
      expect(core.getInput).toHaveBeenCalledWith("strictNewFiles")
      expect(core.getInput).toHaveBeenCalledWith("maxViolationsForModifiedFiles")
      expect(core.getInput).toHaveBeenCalledWith("maxCriticalViolationsForModifiedFiles")
    })

    it("should handle non-PR events", () => {
      // Mock input values
      core.getInput.mockImplementation((name) => {
        const inputs = {
          "github-token": "mock-token",
          sourcePath: "src/",
          "file-types-config": JSON.stringify([]),
          "check-name": "Code Quality Check",
        }
        return inputs[name] || ""
      })

      // Mock github context for a non-PR event
      github.context.eventName = "push"

      // Call the function
      const config = loadConfig()

      // Verify isPullRequest is false
      expect(config.isPullRequest).toBe(false)

      // Restore github context
      github.context.eventName = "pull_request"
    })

    it("should throw an error if configuration loading fails", () => {
      // Mock getInput to throw an error
      core.getInput.mockImplementation(() => {
        throw new Error("Input error")
      })

      // Expect loadConfig to throw an error
      expect(() => loadConfig()).toThrow("Failed to load configuration: Input error")
    })

    it("should handle invalid JSON in file-types-config", () => {
      // Mock input values with invalid JSON
      core.getInput.mockImplementation((name) => {
        if (name === "file-types-config") {
          return "invalid-json"
        }
        return ""
      })

      // Expect loadConfig to throw an error
      expect(() => loadConfig()).toThrow("Failed to load configuration")
    })
  })
  describe("nonBlockingSeverities and pmdVersion", () => {
    const baseInputs = {
      "github-token": "mock-token",
      sourcePath: "src/",
      "file-types-config": "[]",
      outputFormats: "github",
    }
    const withInputs = (extra) =>
      core.getInput.mockImplementation((name) => ({ ...baseInputs, ...extra })[name] || "")

    it("parses a comma-separated severity list (trim, lower-case, no duplicates)", () => {
      withInputs({ nonBlockingSeverities: " Low, info ,low" })
      expect(loadConfig().nonBlockingSeverities).toEqual(["low", "info"])
    })

    it("ignores unknown severities", () => {
      withInputs({ nonBlockingSeverities: "low,warning" })
      expect(loadConfig().nonBlockingSeverities).toEqual(["low"])
    })

    it("defaults to no advisory severities and PMD 7.0.0", () => {
      withInputs({})
      const config = loadConfig()
      expect(config.nonBlockingSeverities).toEqual([])
      expect(config.pmdVersion).toBe("7.0.0")
    })

    it("accepts a PMD release number", () => {
      withInputs({ pmdVersion: "7.28.0" })
      expect(loadConfig().pmdVersion).toBe("7.28.0")
      expect(parsePmdVersion("7.0.0-rc4")).toBe("7.0.0-rc4")
    })

    it("rejects a PMD version that is not a plain release number", () => {
      withInputs({ pmdVersion: "7.28.0/../../evil" })
      expect(() => loadConfig()).toThrow("Invalid pmdVersion")
      expect(() => parsePmdVersion("latest")).toThrow("Invalid pmdVersion")
    })

    it("honours an explicit 0 for the thresholds (was silently turned into 10)", () => {
      withInputs({ maxViolationsForModifiedFiles: "0", maxMediumViolations: "0" })
      const config = loadConfig()
      expect(config.maxViolationsForModifiedFiles).toBe(0)
      expect(config.maxMediumViolations).toBe(0)
    })

    it("uses the defaults when thresholds are empty or invalid", () => {
      withInputs({ maxViolationsForModifiedFiles: "", maxMediumViolations: "abc" })
      const config = loadConfig()
      expect(config.maxViolationsForModifiedFiles).toBe(10)
      expect(config.maxMediumViolations).toBe(10)
      expect(config.maxCriticalViolations).toBe(0)
    })

    it("exposes the severity parser", () => {
      expect(parseNonBlockingSeverities("")).toEqual([])
      expect(parseNonBlockingSeverities("MEDIUM")).toEqual(["medium"])
    })
  })
})
