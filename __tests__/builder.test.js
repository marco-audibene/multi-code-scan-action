const { evaluateResults } = require("../src/builder")
const logger = require("../src/utils/logger")

jest.mock("../src/utils/logger", () => ({
  logSectionHeader: jest.fn(),
  logSubsectionHeader: jest.fn(),
  logSuccess: jest.fn(),
  logWarning: jest.fn(),
  logInfo: jest.fn(),
  logError: jest.fn(),
  setOutput: jest.fn(),
  setFailed: jest.fn(),
}))

const v = (file, severity) => ({ file, severity, rule: `Rule-${severity}`, line: 1 })

// Same enforcement settings as sfdx.global
const baseConfig = {
  strictNewFiles: true,
  maxViolationsForModifiedFiles: 10,
  maxCriticalViolationsForModifiedFiles: 0,
  failOnQualityIssues: true,
  maxCriticalViolations: 0,
  maxMediumViolations: 10,
}

const split = (newV, modV) => ({
  allViolations: [...newV, ...modV],
  newFileViolations: newV,
  modifiedFileViolations: modV,
})

const outputs = () => Object.fromEntries(logger.setOutput.mock.calls)

describe("evaluateResults", () => {
  beforeEach(() => jest.clearAllMocks())

  it("without nonBlockingSeverities a low finding in a new file fails (unchanged behaviour)", () => {
    const r = evaluateResults(split([v("New.cls", "low")], []), baseConfig)
    expect(r.shouldFail).toBe(true)
    expect(logger.setFailed).toHaveBeenCalled()
  })

  it("advisory severities in new files do not fail the check", () => {
    const r = evaluateResults(split([v("New.cls", "low"), v("New.cls", "info")], []), {
      ...baseConfig,
      nonBlockingSeverities: ["low", "info"],
    })
    expect(r.shouldFail).toBe(false)
    expect(r.totalViolations).toBe(2)
    expect(r.nonBlockingViolations).toBe(2)
    expect(r.blockingViolations).toBe(0)
    expect(logger.setFailed).not.toHaveBeenCalled()
    expect(outputs()["total-violations"]).toBe(2)
    expect(outputs()["non-blocking-violations"]).toBe(2)
    expect(outputs()["action-required"]).toBe(false)
  })

  it("advisory severities do not count towards the modified-file total", () => {
    const mod = [...Array(15)].map(() => v("Old.cls", "low")).concat([v("Old.cls", "medium")])
    const r = evaluateResults(split([], mod), { ...baseConfig, nonBlockingSeverities: ["low"] })
    expect(r.shouldFail).toBe(false)
    expect(r.modifiedFileViolations).toBe(1)
  })

  it("blocking severities still fail when advisory ones are present", () => {
    const r = evaluateResults(split([v("New.cls", "low"), v("New.cls", "medium")], []), {
      ...baseConfig,
      nonBlockingSeverities: ["low", "info"],
    })
    expect(r.shouldFail).toBe(true)
    expect(r.failureReasons[0]).toContain("New files have 1 violations")
  })

  it("critical findings in modified files still fail", () => {
    const r = evaluateResults(split([], [v("Old.cls", "critical"), v("Old.cls", "info")]), {
      ...baseConfig,
      nonBlockingSeverities: ["info"],
    })
    expect(r.shouldFail).toBe(true)
    expect(r.failureReasons[0]).toContain("1 critical/high")
  })

  it("the violations output still contains advisory findings", () => {
    evaluateResults(split([v("New.cls", "low")], []), { ...baseConfig, nonBlockingSeverities: ["low"] })
    expect(JSON.parse(outputs()["violations"])).toHaveLength(1)
  })
})
