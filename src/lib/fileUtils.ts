import { File, Paths } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        resolve(result.slice(commaIdx + 1));
      } else {
        reject(new Error('Invalid data URL from FileReader'));
      }
    };
    reader.onerror = () => reject(new Error('FileReader failed to read file'));
    reader.readAsDataURL(blob);
  });

/**
 * Reads any readable local URI (documentDirectory, cacheDirectory, content://)
 * as a Base64 string.
 */
export const readUriAsBase64 = async (uri: string): Promise<string> => {
  // 1. Modern Expo SDK 58 File API
  try {
    const modernFile = new File(uri);
    const b64 = await modernFile.base64();
    if (b64 && b64.length > 0) {
      return b64;
    }
  } catch {}

  // 2. React Native fetch + Blob + FileReader fallback
  try {
    const res = await fetch(uri);
    if (res.ok) {
      const blob = await res.blob();
      const b64 = await blobToBase64(blob);
      if (b64 && b64.length > 0) {
        return b64;
      }
    }
  } catch {}

  // 3. Legacy Expo FileSystem fallback
  return FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
};

export const saveBase64ToPermanentFile = async (
  base64: string,
  fileName: string
): Promise<string> => {
  // Prefer modern File + Paths.document (always inside app-scoped document directory)
  try {
    const target = new File(Paths.document, fileName);
    target.create({ intermediates: true, overwrite: true });
    target.write(base64, { encoding: 'base64' });
    return target.uri;
  } catch {}

  const permanentUri = `${FileSystem.documentDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(permanentUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return permanentUri;
};

export interface PickedFileResult {
  canceled: boolean;
  name?: string;
  base64?: string;
  permanentUri?: string;
}

const extractCleanName = (raw: string | undefined | null, fallback: string): string => {
  if (!raw) return fallback;
  let name = raw;
  try {
    name = decodeURIComponent(name);
  } catch {}
  // Handle Android SAF URIs like "primary:Download/My Book.pdf"
  const lastSlash = name.lastIndexOf('/');
  if (lastSlash !== -1) name = name.slice(lastSlash + 1);
  const lastColon = name.lastIndexOf(':');
  if (lastColon !== -1 && !name.toLowerCase().endsWith('.pdf')) {
    name = name.slice(lastColon + 1);
  }
  return name.trim() || fallback;
};

/**
 * Picks a single file and saves a permanent readable copy in Paths.document.
 * Uses DocumentPicker with copyToCacheDirectory: false FIRST so Android's
 * ContentResolver returns the exact OpenableColumns.DISPLAY_NAME (real filename)
 * AND a readable content:// URI (never Expo Go's blocked cache/DocumentPicker path).
 */
export const pickFileAndSavePermanently = async (
  mimeType: string,
  prefix: string,
  defaultExt: string
): Promise<PickedFileResult> => {
  // 1. Primary: DocumentPicker (copyToCacheDirectory: false) for exact real filename + content:// URI
  try {
    const docRes = await DocumentPicker.getDocumentAsync({
      type: mimeType,
      copyToCacheDirectory: false,
    });

    if (docRes.canceled || !docRes.assets || docRes.assets.length === 0) {
      return { canceled: true };
    }

    const asset = docRes.assets[0];
    const base64 = await readUriAsBase64(asset.uri);
    const rawName = extractCleanName(asset.name, `${prefix}.${defaultExt}`);
    const safeName = `${Date.now()}_${rawName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const permanentUri = await saveBase64ToPermanentFile(base64, safeName);

    return {
      canceled: false,
      name: rawName,
      base64,
      permanentUri,
    };
  } catch (docErr: any) {
    const msg = String(docErr?.message || '').toLowerCase();
    if (msg.includes('cancel')) {
      return { canceled: true };
    }
    console.warn('DocumentPicker fallback to File.pickFileAsync:', docErr);
  }

  // 2. Fallback: Expo SDK 58 File.pickFileAsync
  if (typeof File.pickFileAsync === 'function') {
    const picked = await File.pickFileAsync({
      mimeTypes: mimeType,
      multipleFiles: false,
    });

    if (picked.canceled || !picked.result) {
      return { canceled: true };
    }

    const fileObj = picked.result;
    const base64 = await fileObj.base64();
    const rawName = extractCleanName(fileObj.name, `${prefix}.${defaultExt}`);
    const safeName = `${Date.now()}_${rawName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const permanentUri = await saveBase64ToPermanentFile(base64, safeName);

    return {
      canceled: false,
      name: rawName,
      base64,
      permanentUri,
    };
  }

  throw new Error('Could not open file picker');
};
