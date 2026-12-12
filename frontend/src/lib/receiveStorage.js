let receiveDirectoryHandle = null;

export function setReceiveDirectoryHandle(handle) {
  receiveDirectoryHandle = handle;
}

export function getReceiveDirectoryHandle() {
  return receiveDirectoryHandle;
}

export function assertReceiveDestination(meta, largeFileThreshold) {
  if (meta.size > largeFileThreshold && !receiveDirectoryHandle) {
    throw new Error('The receiver must choose a save folder before receiving files larger than 500 MB.');
  }
}

export async function createNestedFileWriter(meta) {
  if (!receiveDirectoryHandle) throw new Error('Choose a save folder before receiving this file.');

  const rawPath = String(meta.relativePath || meta.name || 'received-file').replace(/\\/g, '/');
  const segments = rawPath.split('/').filter((part) => part && part !== '.' && part !== '..')
    .map((part) => part.replace(/[<>:"|?*\\u0000-\\u001F]/g, '_'));
  const fileName = segments.pop() || 'received-file';
  let directory = receiveDirectoryHandle;
  for (const segment of segments) {
    directory = await directory.getDirectoryHandle(segment, { create: true });
  }
  const fileHandle = await directory.getFileHandle(fileName, { create: true });
  return fileHandle.createWritable();
}
