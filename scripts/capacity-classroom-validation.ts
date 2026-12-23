import type { CalibrationRunResult, ClassroomMeasurement } from "./calibrate-capacity";
import type { CleanupResult } from "./capacity-scenario-runner";

/** Everything that must be back at zero after a classroom run. */
const CLEANUP_COUNTERS = [
  "remainingCapacityContainers",
  "activeSimulationCount",
  "queueWaiting",
  "admissionCurrent",
  "sandboxStartActive",
  "sandboxStartWaiting",
] as const satisfies readonly (keyof CleanupResult)[];

/** Every expected user was admitted, started and finished without an error. */
export function isClassroomComplete(classroom: ClassroomMeasurement | null, expectedUsers: number): classroom is ClassroomMeasurement {
  return classroom !== null && classroom.requested === expectedUsers && classroom.admitted >= expectedUsers
    && classroom.started === expectedUsers && classroom.successful === expectedUsers
    && classroom.rejected === 0 && classroom.failed === 0 && classroom.incomplete === 0 && classroom.errors.length === 0;
}

/** The classroom run proves an admission limit of `expectedUsers`: complete, allowed by the backend and cleaned up. */
export function isAdmissionValidated(classroom: ClassroomMeasurement | null, expectedUsers: number): boolean {
  return isClassroomComplete(classroom, expectedUsers)
    && classroom.runtimeConfiguration.simulationAdmissionMax >= expectedUsers
    && CLEANUP_COUNTERS.every((counter) => classroom.cleanup[counter] === 0);
}

/** All sandbox-start waits were measured by the backend, in the classroom run or else in every startup run. */
export function hasCompleteStartupSlotSamples({ classroom, startup }: CalibrationRunResult["phases"]): boolean {
  if (!classroom) {
    return startup.length > 0 && startup.every((measurement) => measurement.startupSlotWaitSamplesComplete === true);
  }
  return classroom.authoritativeSandboxStartWaitSamplesComplete === true
    && classroom.startupSlotWaitMs.length === classroom.authoritativeSandboxStartWaitSamplesExpected;
}
