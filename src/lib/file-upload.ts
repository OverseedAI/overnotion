import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { lookup } from 'mime-types';
import {
  createFileUpload,
  sendFileUpload,
  completeFileUpload,
  getFileUpload,
} from './client.js';
import type {
  CreateFileUploadParameters,
  BlockObjectRequest,
} from '@notionhq/client/build/src/api-endpoints';

export interface FileUploadOptions {
  filePath?: string;
  filename?: string;
  contentType?: string;
  mode?: 'single_part' | 'multi_part';
  data?: Buffer | string;
}

export interface UploadResult {
  uploadId: string;
  status: 'pending' | 'uploaded' | 'expired' | 'failed';
  filename?: string;
  contentType?: string;
  contentLength?: number;
  expiryTime?: string;
  url?: string;
}

/**
 * Upload a file to Notion using the File Upload API
 * 
 * @param options - File upload options
 * @param apiKey - Notion API key
 * @param configPath - Config path
 * @returns Upload result with file ID and status
 */
export async function uploadFile(
  options: FileUploadOptions,
  apiKey?: string,
  configPath?: string
): Promise<UploadResult> {
  let fileData: Buffer;
  let filename: string;
  let contentType: string;
  let contentLength: number;

  // Get file data
  if (options.filePath) {
    // Read from file path
    fileData = readFileSync(options.filePath);
    filename = options.filename || basename(options.filePath);
    contentType = options.contentType || lookup(options.filePath) || 'application/octet-stream';
    contentLength = statSync(options.filePath).size;
  } else if (options.data) {
    // Use provided data
    fileData = Buffer.isBuffer(options.data) ? options.data : Buffer.from(options.data);
    filename = options.filename || 'upload';
    contentType = options.contentType || 'application/octet-stream';
    contentLength = fileData.length;
  } else {
    throw new Error('Either filePath or data must be provided');
  }

  // Determine upload mode based on file size
  const mode = options.mode || (contentLength > 5 * 1024 * 1024 ? 'multi_part' : 'single_part');
  
  // Create file upload
  const createParams: CreateFileUploadParameters = {
    mode,
    filename,
    content_type: contentType,
  };

  // For multi-part uploads, calculate number of parts (5MB chunks)
  if (mode === 'multi_part') {
    const chunkSize = 5 * 1024 * 1024; // 5MB
    const numberOfParts = Math.ceil(contentLength / chunkSize);
    createParams.number_of_parts = numberOfParts;
  }

  const uploadObject = await createFileUpload(createParams, apiKey, configPath);

  try {
    if (mode === 'single_part') {
      // Single part upload - convert Buffer to Blob
      const blob = new Blob([fileData], { type: contentType });
      await sendFileUpload({
        file_upload_id: uploadObject.id,
        file: {
          filename,
          data: blob,
        },
      }, apiKey, configPath);
    } else {
      // Multi-part upload
      const chunkSize = 5 * 1024 * 1024; // 5MB
      const numberOfParts = Math.ceil(contentLength / chunkSize);

      for (let partNumber = 1; partNumber <= numberOfParts; partNumber++) {
        const start = (partNumber - 1) * chunkSize;
        const end = Math.min(start + chunkSize, contentLength);
        const chunk = fileData.slice(start, end);
        const chunkBlob = new Blob([chunk], { type: contentType });

        await sendFileUpload({
          file_upload_id: uploadObject.id,
          file: {
            filename,
            data: chunkBlob,
          },
          part_number: partNumber.toString(),
        }, apiKey, configPath);
      }

      // Complete multi-part upload
      await completeFileUpload({
        file_upload_id: uploadObject.id,
      }, apiKey, configPath);
    }

    // Get final status
    const finalStatus = await getFileUpload({
      file_upload_id: uploadObject.id,
    }, apiKey, configPath);

    return {
      uploadId: finalStatus.id,
      status: finalStatus.status,
      filename: finalStatus.filename || undefined,
      contentType: finalStatus.content_type || undefined,
      contentLength: finalStatus.content_length || undefined,
      expiryTime: finalStatus.expiry_time || undefined,
      url: finalStatus.upload_url,
    };
  } catch (error) {
    // If upload failed, still return the upload object for debugging
    return {
      uploadId: uploadObject.id,
      status: 'failed',
      filename: uploadObject.filename || undefined,
      contentType: uploadObject.content_type || undefined,
      contentLength: uploadObject.content_length || undefined,
      expiryTime: uploadObject.expiry_time || undefined,
    };
  }
}

/**
 * Create an image block with an uploaded file
 * 
 * @param uploadResult - Result from uploadFile
 * @param caption - Optional caption for the image
 * @returns Image block object
 */
export function createImageBlockFromUpload(
  uploadResult: UploadResult,
  caption?: string
): BlockObjectRequest {
  return {
    object: 'block',
    type: 'image',
    image: {
      type: 'file_upload',
      file_upload: {
        id: uploadResult.uploadId,
      },
      caption: caption ? [{ type: 'text', text: { content: caption } }] : [],
    },
  } as BlockObjectRequest;
}

/**
 * Create a file block with an uploaded file
 * 
 * @param uploadResult - Result from uploadFile
 * @param caption - Optional caption for the file
 * @returns File block object
 */
export function createFileBlockFromUpload(
  uploadResult: UploadResult,
  caption?: string
): BlockObjectRequest {
  return {
    object: 'block',
    type: 'file',
    file: {
      type: 'file_upload',
      file_upload: {
        id: uploadResult.uploadId,
      },
      caption: caption ? [{ type: 'text', text: { content: caption } }] : [],
      name: uploadResult.filename || 'Uploaded File',
    },
  } as BlockObjectRequest;
}

/**
 * Helper to determine if a file type is an image
 * 
 * @param filePath - Path to the file
 * @returns True if the file is an image
 */
export function isImageFile(filePath: string): boolean {
  const contentType = lookup(filePath) || '';
  return contentType.startsWith('image/');
}