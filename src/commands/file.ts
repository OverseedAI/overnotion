import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getFileUpload,
  listFileUploads,
  appendBlockChildren,
} from '../lib/client.js';
import { 
  uploadFile,
  createImageBlockFromUpload,
  createFileBlockFromUpload,
  isImageFile,
} from '../lib/file-upload.js';
import { getApiKey } from '../lib/config.js';
import { handleError, requireAuth } from '../lib/errors.js';
import { output, success, parseFieldsInput } from '../lib/output.js';
import type { GlobalOptions } from '../types/index.js';

export function createFileCommand(): Command {
  const file = new Command('file')
    .description('File upload operations');

  file
    .command('upload <file-path>')
    .description('Upload a file to Notion')
    .option('--filename <name>', 'Custom filename')
    .option('--content-type <type>', 'Custom content type')
    .option('--mode <mode>', 'Upload mode (single_part, multi_part)', 'auto')
    .action(async (filePath: string, options: {
      filename?: string;
      contentType?: string;
      mode?: string;
    }) => {
      const globalOpts = file.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const resolvedPath = resolve(filePath);
        if (!existsSync(resolvedPath)) {
          console.error(chalk.red(`Error: File not found: ${resolvedPath}`));
          process.exit(1);
        }

        console.log(chalk.gray(`Uploading file: ${resolvedPath}`));
        
        const mode = options.mode === 'auto' ? undefined : options.mode as 'single_part' | 'multi_part';
        
        const result = await uploadFile({
          filePath: resolvedPath,
          filename: options.filename,
          contentType: options.contentType,
          mode,
        }, apiKey, globalOpts.config);

        const outputFormat = globalOpts.output || 'table';
        
        if (outputFormat === 'table') {
          success('File uploaded successfully!');
          console.log(`\n${chalk.cyan('Upload ID:')} ${result.uploadId}`);
          console.log(`${chalk.cyan('Status:')} ${result.status}`);
          if (result.filename) console.log(`${chalk.cyan('Filename:')} ${result.filename}`);
          if (result.contentType) console.log(`${chalk.cyan('Content Type:')} ${result.contentType}`);
          if (result.contentLength) console.log(`${chalk.cyan('Size:')} ${result.contentLength} bytes`);
          if (result.expiryTime) console.log(`${chalk.cyan('Expires:')} ${result.expiryTime}`);
        } else {
          output(result, outputFormat, { fields: globalOpts.fields });
        }

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  file
    .command('attach <file-path> <page-id>')
    .description('Upload a file and attach it to a page')
    .option('--filename <name>', 'Custom filename')
    .option('--content-type <type>', 'Custom content type')
    .option('--mode <mode>', 'Upload mode (single_part, multi_part)', 'auto')
    .option('--caption <text>', 'Caption for the file/image')
    .option('--as-file', 'Force attachment as file block (default: auto-detect)')
    .action(async (filePath: string, pageId: string, options: {
      filename?: string;
      contentType?: string;
      mode?: string;
      caption?: string;
      asFile?: boolean;
    }) => {
      const globalOpts = file.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const resolvedPath = resolve(filePath);
        if (!existsSync(resolvedPath)) {
          console.error(chalk.red(`Error: File not found: ${resolvedPath}`));
          process.exit(1);
        }

        console.log(chalk.gray(`Uploading and attaching file: ${resolvedPath}`));
        
        const mode = options.mode === 'auto' ? undefined : options.mode as 'single_part' | 'multi_part';
        
        // Upload the file
        const uploadResult = await uploadFile({
          filePath: resolvedPath,
          filename: options.filename,
          contentType: options.contentType,
          mode,
        }, apiKey, globalOpts.config);

        if (uploadResult.status !== 'uploaded') {
          console.error(chalk.red(`Error: Upload failed with status: ${uploadResult.status}`));
          process.exit(1);
        }

        // Create appropriate block based on file type
        const isImage = !options.asFile && isImageFile(resolvedPath);
        const block = isImage 
          ? createImageBlockFromUpload(uploadResult, options.caption)
          : createFileBlockFromUpload(uploadResult, options.caption);

        // Attach to page
        const response = await appendBlockChildren(pageId, [block], apiKey, globalOpts.config);

        const outputFormat = globalOpts.output || 'table';
        
        if (outputFormat === 'table') {
          success(`File attached to page successfully as ${isImage ? 'image' : 'file'} block!`);
          console.log(`\n${chalk.cyan('Upload ID:')} ${uploadResult.uploadId}`);
          console.log(`${chalk.cyan('Block ID:')} ${response.results[0]?.id || 'N/A'}`);
          console.log(`${chalk.cyan('Block Type:')} ${isImage ? 'image' : 'file'}`);
          console.log(`${chalk.cyan('Status:')} ${uploadResult.status}`);
        } else {
          output({
            upload: uploadResult,
            block: response.results[0],
            block_type: isImage ? 'image' : 'file',
          }, outputFormat, { fields: globalOpts.fields });
        }

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  file
    .command('status <upload-id>')
    .description('Get the status of a file upload')
    .action(async (uploadId: string) => {
      const globalOpts = file.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const uploadStatus = await getFileUpload({
          file_upload_id: uploadId,
        }, apiKey, globalOpts.config);

        const outputFormat = globalOpts.output || 'table';
        
        if (outputFormat === 'table') {
          console.log(chalk.bold('\nFile Upload Status\n'));
          console.log(`${chalk.cyan('ID:')} ${uploadStatus.id}`);
          console.log(`${chalk.cyan('Status:')} ${uploadStatus.status}`);
          console.log(`${chalk.cyan('Created:')} ${uploadStatus.created_time}`);
          console.log(`${chalk.cyan('Last Edited:')} ${uploadStatus.last_edited_time}`);
          if (uploadStatus.filename) console.log(`${chalk.cyan('Filename:')} ${uploadStatus.filename}`);
          if (uploadStatus.content_type) console.log(`${chalk.cyan('Content Type:')} ${uploadStatus.content_type}`);
          if (uploadStatus.content_length) console.log(`${chalk.cyan('Size:')} ${uploadStatus.content_length} bytes`);
          if (uploadStatus.expiry_time) console.log(`${chalk.cyan('Expires:')} ${uploadStatus.expiry_time}`);
          console.log(`${chalk.cyan('In Trash:')} ${uploadStatus.in_trash}`);
          
          if (uploadStatus.number_of_parts) {
            console.log(`${chalk.cyan('Parts:')} ${uploadStatus.number_of_parts.sent}/${uploadStatus.number_of_parts.total}`);
          }
          
          if (uploadStatus.file_import_result) {
            console.log(`\n${chalk.bold('Import Result:')}`);
            console.log(`${chalk.cyan('Type:')} ${uploadStatus.file_import_result.type}`);
            if (uploadStatus.file_import_result.type === 'success') {
              console.log(`${chalk.cyan('Imported:')} ${uploadStatus.file_import_result.success}`);
            } else {
              const error = uploadStatus.file_import_result.error;
              console.log(`${chalk.cyan('Error Type:')} ${error.type}`);
              console.log(`${chalk.cyan('Error Code:')} ${error.code}`);
              console.log(`${chalk.cyan('Message:')} ${error.message}`);
            }
          }
        } else {
          output(uploadStatus, outputFormat, { fields: globalOpts.fields });
        }

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  file
    .command('list')
    .description('List file uploads')
    .option('--status <status>', 'Filter by status (pending, uploaded, expired, failed)')
    .option('--page-size <size>', 'Number of results per page (1-100)', '50')
    .option('--cursor <cursor>', 'Start cursor for pagination')
    .action(async (options: {
      status?: string;
      pageSize?: string;
      cursor?: string;
    }) => {
      const globalOpts = file.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const pageSize = parseInt(options.pageSize || '50', 10);
        if (pageSize < 1 || pageSize > 100) {
          console.error(chalk.red('Error: Page size must be between 1 and 100'));
          process.exit(1);
        }

        const validStatuses = ['pending', 'uploaded', 'expired', 'failed'];
        if (options.status && !validStatuses.includes(options.status)) {
          console.error(chalk.red(`Error: Invalid status. Valid statuses: ${validStatuses.join(', ')}`));
          process.exit(1);
        }

        const response = await listFileUploads({
          status: options.status as any,
          page_size: pageSize,
          start_cursor: options.cursor,
        }, apiKey, globalOpts.config);

        const outputFormat = globalOpts.output || 'table';
        const fields = parseFieldsInput(globalOpts.fields);

        if (outputFormat !== 'table' || fields) {
          output(response, outputFormat, { fields: globalOpts.fields });
          return;
        }

        if (response.results.length === 0) {
          console.log(chalk.yellow('No file uploads found.'));
          return;
        }

        console.log(chalk.bold(`\nFile Uploads (${response.results.length}):\n`));

        for (const upload of response.results) {
          console.log(`${chalk.cyan('ID:')} ${upload.id}`);
          console.log(`${chalk.cyan('Status:')} ${upload.status}`);
          console.log(`${chalk.cyan('Created:')} ${upload.created_time}`);
          if (upload.filename) console.log(`${chalk.cyan('Filename:')} ${upload.filename}`);
          if (upload.content_type) console.log(`${chalk.cyan('Type:')} ${upload.content_type}`);
          if (upload.content_length) console.log(`${chalk.cyan('Size:')} ${upload.content_length} bytes`);
          console.log('');
        }

        if (response.has_more) {
          console.log(chalk.gray(`Next cursor: ${response.next_cursor}`));
        }

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  return file;
}