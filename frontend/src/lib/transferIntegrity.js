export function assertCompleteTransfer({ finalReceived, expectedSize, receivedSize }) {
  if (!finalReceived) {
    throw new Error('Transfer ended without an authenticated final chunk');
  }
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 0 || receivedSize !== expectedSize) {
    throw new Error(`Transfer size mismatch: expected ${expectedSize} bytes, received ${receivedSize}`);
  }
}
