import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReadableTaskNumber1794700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE tasks
      ADD task_number INT UNSIGNED NOT NULL,
      ADD UNIQUE INDEX uq_tasks_workspace_task_number
      (workspace_id, task_number)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE tasks
      DROP INDEX uq_tasks_workspace_task_number,
      DROP COLUMN task_number
    `);
  }
}
