import { runLifeOsAiEvaluation } from "./eval-runner.js";

async function main(): Promise<void> {
  const { report, capturedLogLines, privacyAuditViolations } = await runLifeOsAiEvaluation();
  process.stdout.write(
    `${JSON.stringify(
      {
        capturedLogCount: capturedLogLines.length,
        privacyAuditPassed: privacyAuditViolations.length === 0,
        privacyAuditViolations,
        report,
      },
      null,
      2,
    )}\n`,
  );
  if (report.overall.passedCases < report.overall.totalCases || privacyAuditViolations.length > 0) {
    process.exitCode = 1;
  }
}

void main();
