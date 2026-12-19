interface FileSystemHandlePermissionDescriptor {
  readonly mode?: 'read' | 'readwrite'
}

interface FileSystemHandle {
  queryPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
  requestPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
}

interface Window {
  showDirectoryPicker?: (
    options?: FileSystemHandlePermissionDescriptor,
  ) => Promise<FileSystemDirectoryHandle>
  showOpenFilePicker?: (options?: {
    multiple?: boolean
    startIn?: FileSystemHandle
  }) => Promise<FileSystemFileHandle[]>
}
