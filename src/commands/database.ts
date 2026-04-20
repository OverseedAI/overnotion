import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { listDatabases, getDatabase, createDatabase } from '../lib/client.js';
import { getApiKey, getDefaultDatabase, setDefaultDatabase } from '../lib/config.js';
import { handleError, requireAuth } from '../lib/errors.js';
import { output, parseFieldsInput, success, extractDatabaseTitle } from '../lib/output.js';
import type { GlobalOptions, DatabaseObjectResponse } from '../types/index.js';

export function createDatabaseCommand(): Command {
  const db = new Command('db')
    .alias('database')
    .description('Database operations');

  db
    .command('list')
    .description('List all databases accessible to the integration')
    .option('--set-default', 'Interactively set a default database')
    .action(async (options: { setDefault?: boolean }) => {
      const globalOpts = db.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const response = await listDatabases(apiKey, globalOpts.config);
        // Note: With the latest API, database search doesn't work the same way
        const databases = response.results.filter(
          (r: any): r is DatabaseObjectResponse => r.object === 'database'
        );

        if (databases.length === 0) {
          console.log(chalk.yellow('No databases found. Database listing via search is limited in the current API.'));
          return;
        }

        if (options.setDefault) {
          const choices = databases.map(db => ({
            name: `${extractDatabaseTitle(db)} (${db.id})`,
            value: db.id,
          }));

          const { databaseId } = await inquirer.prompt([
            {
              type: 'list',
              name: 'databaseId',
              message: 'Select a default database:',
              choices,
            },
          ]);

          setDefaultDatabase(databaseId, globalOpts.config);
          success(`Default database set to: ${databaseId}`);
        } else {
          output(databases, globalOpts.output || 'table', { fields: globalOpts.fields });
        }

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  db
    .command('get <database-id>')
    .description('Get database information')
    .action(async (databaseId: string) => {
      const globalOpts = db.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const resolvedId = databaseId === 'default'
          ? getDefaultDatabase(globalOpts.config) || databaseId
          : databaseId;

        const database = await getDatabase(resolvedId, apiKey, globalOpts.config) as DatabaseObjectResponse;

        const outputFormat = globalOpts.output || 'table';
        const fields = parseFieldsInput(globalOpts.fields);

        if (outputFormat !== 'table' || fields) {
          output(database, outputFormat, { fields: globalOpts.fields });
          return;
        }

        console.log(chalk.bold(`\nDatabase: ${extractDatabaseTitle(database)}\n`));
        console.log(`${chalk.cyan('ID:')} ${database.id}`);
        console.log(`${chalk.cyan('URL:')} ${database.url}`);
        console.log(`${chalk.cyan('Inline:')} ${database.is_inline}`);
        console.log(`${chalk.cyan('In Trash:')} ${database.in_trash}`);
        console.log(`${chalk.cyan('Locked:')} ${database.is_locked}`);
        console.log(`${chalk.cyan('Created:')} ${database.created_time}`);
        console.log(`${chalk.cyan('Last Edited:')} ${database.last_edited_time}`);

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  db
    .command('create')
    .description('Create a new database')
    .requiredOption('-p, --parent <page-id>', 'Parent page ID')
    .requiredOption('-t, --title <title>', 'Database title')
    .action(async (options: {
      parent: string;
      title: string;
    }) => {
      const globalOpts = db.optsWithGlobals<GlobalOptions>();

      try {
        const apiKey = getApiKey(globalOpts.config);
        requireAuth(apiKey);

        const database = await createDatabase(
          {
            parentPageId: options.parent,
            title: [{ type: 'text', text: { content: options.title } }],
          },
          apiKey,
          globalOpts.config
        ) as DatabaseObjectResponse;

        success(`Database created successfully!`);
        console.log(`\n${chalk.cyan('ID:')} ${database.id}`);
        console.log(`${chalk.cyan('URL:')} ${database.url}`);

      } catch (error) {
        handleError(error, globalOpts.verbose);
      }
    });

  return db;
}