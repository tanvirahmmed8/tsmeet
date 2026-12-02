export type VideoPublishPolicy = {
  videoCodec: 'vp8' | 'vp9';
  backupCodec: boolean;
  backupCodecPolicy?: 'prefer-regression';
  scalabilityMode?: 'L3T3_KEY';
};

/**
 * Prefer VP9 SVC where the browser can publish it. VP8 remains the explicit
 * compatibility path; VP9's backup track is only requested when it is useful.
 */
export function getVideoPublishPolicy(supportsVp9: boolean): VideoPublishPolicy {
  if (!supportsVp9) return { videoCodec: 'vp8', backupCodec: false };
  return {
    videoCodec: 'vp9',
    backupCodec: true,
    backupCodecPolicy: 'prefer-regression',
    scalabilityMode: 'L3T3_KEY',
  };
}
