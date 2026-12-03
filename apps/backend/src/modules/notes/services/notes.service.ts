import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';

import {
  ActivitiesService,
  recordActivity,
} from '../../activities/services/activities.service';
import { WorkspacesService } from '../../workspaces/services/workspaces.service';
import { assertWorkspaceWritable } from '../../workspaces/workspace-policy';
import { CreateNoteDto } from '../dto/create-note.dto';
import { ListNotesDto } from '../dto/list-notes.dto';
import { NoteResponseDto } from '../dto/note-response.dto';
import { Note } from '../entities/note.entity';
import { NoteMapper } from '../mappers/note.mapper';
import { UpdateNoteDto } from '../dto/update-note.dto';

@Injectable()
export class NotesService {
  constructor(
    @InjectRepository(Note)
    private readonly notesRepository: Repository<Note>,
    private readonly workspacesService: WorkspacesService,
    private readonly activitiesService: ActivitiesService,
  ) {}

  async create(
    workspaceId: string,
    userId: string,
    dto: CreateNoteDto,
  ): Promise<NoteResponseDto> {
    const workspace = await this.workspacesService.findOneForUser(
      workspaceId,
      userId,
    );
    assertWorkspaceWritable(workspace);

    const title = dto.title.trim();

    if (!title) {
      throw new BadRequestException('Note title is required');
    }

    const now = new Date();

    const note = this.notesRepository.create({
      id: randomUUID(),
      workspaceId,
      creatorId: userId,
      title,
      content: dto.content ?? null,
      pinnedAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    const savedNote = await this.notesRepository.save(note);

    await this.recordNoteActivity(savedNote, userId, 'NOTE_CREATED');

    return NoteMapper.toResponse(savedNote);
  }

  async findAll(
    workspaceId: string,
    userId: string,
    query: ListNotesDto,
  ): Promise<NoteResponseDto[]> {
    await this.workspacesService.findOneForUser(workspaceId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const notes = await this.notesRepository.find({
      where: {
        workspaceId,
        deletedAt: IsNull(),
      },
      order: {
        pinnedAt: 'DESC',
        updatedAt: 'DESC',
        createdAt: 'DESC',
        id: 'DESC',
      },
      skip: (page - 1) * limit,
      take: limit,
    });
    //array method
    return notes.map((note) => NoteMapper.toResponse(note));
  }

  async findOne(
    workspaceId: string,
    noteId: string,
    userId: string,
  ): Promise<NoteResponseDto> {
    await this.workspacesService.findOneForUser(workspaceId, userId);

    const note = await this.notesRepository.findOne({
      where: {
        id: noteId,
        workspaceId,
        deletedAt: IsNull(),
      },
    });

    if (!note) {
      throw new NotFoundException('Note not found');
    }

    return NoteMapper.toResponse(note);
  }

  async update(
    workspaceId: string,
    noteId: string,
    userId: string,
    dto: UpdateNoteDto,
  ): Promise<NoteResponseDto> {
    if (
      dto.title === undefined &&
      dto.content === undefined &&
      dto.pinned === undefined
    ) {
      throw new BadRequestException('No changes provided');
    }

    const workspace = await this.workspacesService.findOneForUser(
      workspaceId,
      userId,
    );
    assertWorkspaceWritable(workspace);

    const note = await this.notesRepository.findOne({
      where: { id: noteId, workspaceId, deletedAt: IsNull() },
    });

    if (!note) {
      throw new NotFoundException('Note not found');
    }

    if (note.creatorId !== userId && workspace.ownerId !== userId) {
      throw new ForbiddenException();
    }

    const changes: Partial<Note> = {};

    if (dto.title !== undefined) {
      const title = dto.title.trim();

      if (!title) {
        throw new BadRequestException('Note title is required');
      }

      changes.title = title;
      changes.updatedAt = new Date();
    }

    if (dto.content !== undefined) {
      changes.content = dto.content;
      changes.updatedAt = new Date();
    }

    if (dto.pinned !== undefined) {
      changes.pinnedAt = dto.pinned ? (note.pinnedAt ?? new Date()) : null;
    }

    const result = await this.notesRepository.update(
      { id: noteId, workspaceId, deletedAt: IsNull() },
      changes,
    );

    if (!result.affected) {
      throw new NotFoundException('Note not found');
    }

    const updatedNote = await this.notesRepository.findOne({
      where: { id: noteId, workspaceId, deletedAt: IsNull() },
    });

    if (!updatedNote) {
      throw new NotFoundException('Note not found');
    }

    if (
      (changes.title !== undefined && changes.title !== note.title) ||
      (changes.content !== undefined && changes.content !== note.content)
    ) {
      await this.recordNoteActivity(updatedNote, userId, 'NOTE_UPDATED');
    }

    if (dto.pinned !== undefined && dto.pinned !== Boolean(note.pinnedAt)) {
      const actionType = dto.pinned ? 'NOTE_PINNED' : 'NOTE_UNPINNED';
      await this.recordNoteActivity(updatedNote, userId, actionType);
    }

    return NoteMapper.toResponse(updatedNote);
  }

  async remove(
    workspaceId: string,
    noteId: string,
    userId: string,
  ): Promise<void> {
    const workspace = await this.workspacesService.findOneForUser(
      workspaceId,
      userId,
    );
    assertWorkspaceWritable(workspace);

    const note = await this.notesRepository.findOne({
      where: { id: noteId, workspaceId, deletedAt: IsNull() },
    });

    if (!note) {
      throw new NotFoundException('Note not found');
    }

    if (note.creatorId !== userId && workspace.ownerId !== userId) {
      throw new ForbiddenException();
    }

    const result = await this.notesRepository.update(
      { id: noteId, workspaceId, deletedAt: IsNull() },
      { deletedAt: new Date() },
    );

    if (!result.affected) {
      throw new NotFoundException('Note not found');
    }

    await this.recordNoteActivity(note, userId, 'NOTE_DELETED');
  }

  private recordNoteActivity(note: Note, userId: string, actionType: string) {
    return recordActivity(this.activitiesService, {
      workspaceId: note.workspaceId,
      actorUserId: userId,
      actionType,
      resourceType: 'note',
      resourceId: note.id,
      metadata: { title: note.title },
    });
  }
}
