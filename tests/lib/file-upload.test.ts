import { describe, it, expect } from 'vitest';
import { isImageFile, createImageBlockFromUpload, createFileBlockFromUpload } from '../../src/lib/file-upload.js';
import type { UploadResult } from '../../src/lib/file-upload.js';

describe('File Upload Utilities', () => {
  describe('isImageFile', () => {
    it('should return true for image files', () => {
      expect(isImageFile('test.png')).toBe(true);
      expect(isImageFile('image.jpg')).toBe(true);
      expect(isImageFile('photo.jpeg')).toBe(true);
      expect(isImageFile('icon.gif')).toBe(true);
      expect(isImageFile('graphic.svg')).toBe(true);
      expect(isImageFile('bitmap.bmp')).toBe(true);
    });

    it('should return false for non-image files', () => {
      expect(isImageFile('document.pdf')).toBe(false);
      expect(isImageFile('script.js')).toBe(false);
      expect(isImageFile('data.json')).toBe(false);
      expect(isImageFile('readme.txt')).toBe(false);
      expect(isImageFile('video.mp4')).toBe(false);
      expect(isImageFile('audio.mp3')).toBe(false);
    });

    it('should handle files without extensions', () => {
      expect(isImageFile('noextension')).toBe(false);
    });

    it('should be case insensitive', () => {
      expect(isImageFile('IMAGE.PNG')).toBe(true);
      expect(isImageFile('Photo.JPEG')).toBe(true);
    });
  });

  describe('createImageBlockFromUpload', () => {
    const mockUploadResult: UploadResult = {
      uploadId: 'test-upload-id-123',
      status: 'uploaded',
      filename: 'test-image.png',
      contentType: 'image/png',
      contentLength: 12345,
    };

    it('should create image block with file_upload type', () => {
      const block = createImageBlockFromUpload(mockUploadResult);
      
      expect(block).toEqual({
        object: 'block',
        type: 'image',
        image: {
          type: 'file_upload',
          file_upload: {
            id: 'test-upload-id-123',
          },
          caption: [],
        },
      });
    });

    it('should include caption when provided', () => {
      const block = createImageBlockFromUpload(mockUploadResult, 'Test caption');
      
      expect(block.image.caption).toEqual([{
        type: 'text',
        text: { content: 'Test caption' }
      }]);
    });

    it('should have empty caption when not provided', () => {
      const block = createImageBlockFromUpload(mockUploadResult);
      
      expect(block.image.caption).toEqual([]);
    });
  });

  describe('createFileBlockFromUpload', () => {
    const mockUploadResult: UploadResult = {
      uploadId: 'test-upload-id-456',
      status: 'uploaded',
      filename: 'document.pdf',
      contentType: 'application/pdf',
      contentLength: 54321,
    };

    it('should create file block with file_upload type', () => {
      const block = createFileBlockFromUpload(mockUploadResult);
      
      expect(block).toEqual({
        object: 'block',
        type: 'file',
        file: {
          type: 'file_upload',
          file_upload: {
            id: 'test-upload-id-456',
          },
          caption: [],
          name: 'document.pdf',
        },
      });
    });

    it('should include caption when provided', () => {
      const block = createFileBlockFromUpload(mockUploadResult, 'Important document');
      
      expect(block.file.caption).toEqual([{
        type: 'text',
        text: { content: 'Important document' }
      }]);
    });

    it('should use default name when filename is not available', () => {
      const uploadWithoutFilename = { ...mockUploadResult, filename: undefined };
      const block = createFileBlockFromUpload(uploadWithoutFilename);
      
      expect(block.file.name).toBe('Uploaded File');
    });

    it('should preserve filename when available', () => {
      const block = createFileBlockFromUpload(mockUploadResult);
      
      expect(block.file.name).toBe('document.pdf');
    });
  });
});