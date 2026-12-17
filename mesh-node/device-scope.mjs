export const isValidDeviceId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
export const isScopedToDevice = (requestedDeviceId, configuredDeviceId) =>
  isValidDeviceId(requestedDeviceId) && isValidDeviceId(configuredDeviceId) && requestedDeviceId === configuredDeviceId;
