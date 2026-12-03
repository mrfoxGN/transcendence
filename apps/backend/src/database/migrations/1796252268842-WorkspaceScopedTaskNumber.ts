import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkspaceScopedTaskNumber1796230000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE tasks
      MODIFY COLUMN task_number INT UNSIGNED NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE tasks
      DROP INDEX uq_tasks_task_number
    `);

    await queryRunner.query(`
      ALTER TABLE tasks
      ADD UNIQUE INDEX uq_tasks_workspace_task_number
      (workspace_id, task_number)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE tasks
      DROP INDEX uq_tasks_workspace_task_number
    `);

    await queryRunner.query(`
      ALTER TABLE tasks
      ADD UNIQUE INDEX uq_tasks_task_number (task_number)
    `);

    await queryRunner.query(`
      ALTER TABLE tasks
      MODIFY COLUMN task_number INT UNSIGNED NOT NULL AUTO_INCREMENT
    `);
  }
}