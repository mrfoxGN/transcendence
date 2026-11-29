import {
  And,
  Or,
  Equal,
  Not,
  LessThan,
  MoreThan,
  MoreThanOrEqual,
} from 'typeorm';


import { WorkspaceMembership } from '../../workspaces/entities/workspace-membership.entity';
import { assertWorkspaceWritable } from '../../workspaces/workspace-policy';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';

import { WorkspacesService } from '../../workspaces/services/workspaces.service';
import { ChatMessageResponseDto } from '../dto/chat-message-response.dto';
import { ListChatMessagesDto } from '../dto/list-chat-messages.dto';
import { SendChatMessageDto } from '../dto/send-chat-message.dto';
import { ChatMessage } from '../entities/chat-message.entity';
import { WorkspaceChatGateway } from '../gateways/workspace-chat.gateway';
import { Workspace } from '../../workspaces/entities/workspace.entity';

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly chatMessagesRepository: Repository<ChatMessage>,
    private readonly workspacesService: WorkspacesService,
    private readonly workspaceChatGateway: WorkspaceChatGateway,
  ) {}

  async unreadCount(
    workspaceId: string,
    userId: string,
  ): Promise<number> {
    await this.workspacesService.findOneForUser(workspaceId, userId);

    const membership = await this.chatMessagesRepository.manager.findOne(
      WorkspaceMembership,
      { where: { workspaceId, userId }, },
    );

    if (!membership) {
      return 0;
    }

    const conditions = {
      workspaceId,
      deletedAt: IsNull(),
      senderId: Or(IsNull(), Not(userId)),
      createdAt: MoreThanOrEqual(membership.joinedAt),
    };

    const lastReadAt = membership.chatReadAt;
    const lastReadId = membership.chatReadMessageId;

    if (lastReadAt === null) {
      return this.chatMessagesRepository.count({ where: conditions });
    }

    const newerMessages = {
      ...conditions,
      createdAt: And(conditions.createdAt, MoreThan(lastReadAt)),
    };

    const where = lastReadId === null
      ? [newerMessages]
      : [
          newerMessages,
          {
            ...conditions,
            createdAt: And(conditions.createdAt, Equal(lastReadAt)),
            id: MoreThan(lastReadId),
          },
        ];

    return this.chatMessagesRepository.count({ where });
  }

  async markRead(
    workspaceId: string,
    userId: string,
    messageId: string,
  ): Promise<void> {
    await this.workspacesService.findOneForUser(workspaceId, userId);

    const message = await this.chatMessagesRepository.findOne({
      where: {
        id: messageId,
        workspaceId,
        deletedAt: IsNull(),
      },
    });

    if (!message) {
      throw new NotFoundException('Message not found');
    }

    const result = await this.chatMessagesRepository.manager.update(
      WorkspaceMembership,
      [
        {
          workspaceId,
          userId,
          chatReadAt: Or(IsNull(), LessThan(message.createdAt)),
        },
        {
          workspaceId,
          userId,
          chatReadAt: Equal(message.createdAt),
          chatReadMessageId: LessThan(message.id),
        },
      ],
      {
        chatReadAt: message.createdAt,
        chatReadMessageId: message.id,
      },
    );

    if (result.affected) {
      this.workspaceChatGateway.emitReadUpdated(userId, workspaceId);
    }
  }

async listMessages(
    workspaceId: string,
    userId: string,
    query: ListChatMessagesDto,
  ): Promise<ChatMessageResponseDto[]> {
    await this.workspacesService.findOneForUser(workspaceId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Invalid page');
    }

    const messages = await this.chatMessagesRepository.find({
      where: {
        workspaceId,
        deletedAt: IsNull(),
      },
      relations: {
        replyTo: true,
      },
      order: {
        createdAt: 'DESC',
        id: 'DESC',
      },
      skip,
      take: limit,
    });

    return messages.reverse().map((message) =>
      this.toMessageResponse(message),
    );
  }
  
  async sendMessage(
    workspaceId: string,
    senderId: string,
    dto: SendChatMessageDto,
  ): Promise<ChatMessageResponseDto> {
    if (typeof dto?.content !== 'string' || !dto.content.trim()) {
      throw new BadRequestException('Message content is required');
    }

    const content = dto.content.trim();

    const result = await this.chatMessagesRepository.manager.transaction(
      async (manager) => {
        const workspace = await manager.findOne(Workspace, {
          where: { id: workspaceId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!workspace) {
          throw new NotFoundException('Workspace not found');
        }

        await this.workspacesService.findOneForUser(
          workspaceId,
          senderId,
        );
        assertWorkspaceWritable(workspace);

        if (dto.requestId) {
          const previous = await manager.findOne(ChatMessage, {
            where: { id: dto.requestId },
            relations: { replyTo: true },
          });

          if (previous) {
            if (
              previous.workspaceId !== workspaceId ||
              previous.senderId !== senderId ||
              previous.deletedAt !== null ||
              previous.content !== content ||
              previous.replyToId !== (dto.replyToId ?? null)
            ) {
              throw new ConflictException(
                'Message request ID is already in use',
              );
            }

            return {
              replay: true,
              message: this.toMessageResponse(previous),
            };
          }
        }

        let replyTo: ChatMessage | null = null;

        if (dto.replyToId) {
          replyTo = await manager.findOne(ChatMessage, {
            where: {
              id: dto.replyToId,
              workspaceId,
              deletedAt: IsNull(),
            },
          });

          if (!replyTo) {
            throw new BadRequestException('Invalid reply message');
          }
        }

        const message = manager.create(ChatMessage, {
          id: dto.requestId ?? randomUUID(),
          workspaceId,
          senderId,
          content,
          replyToId: replyTo?.id ?? null,
          createdAt: new Date(),
          editedAt: null,
          deletedAt: null,
        });

        await manager.insert(ChatMessage, message);

        message.replyTo = replyTo;

        return {
          replay: false,
          message: this.toMessageResponse(message),
        };
      },
    );

    if (!result.replay) {
      this.workspaceChatGateway.emitMessageCreated(
        workspaceId,
        result.message,
      );
    }

    return result.message;
  }

  private toMessageResponse(
    message: ChatMessage,
  ): ChatMessageResponseDto {
    const replyTo = message.replyTo;

    return {
      id: message.id,
      workspaceId: message.workspaceId,
      senderId: message.senderId,
      content: message.content,
      createdAt: message.createdAt,
      ...(message.replyToId
        ? {
            reply: {
              id: message.replyToId,
              senderId:
                replyTo && !replyTo.deletedAt
                  ? replyTo.senderId
                  : null,
              preview:
                replyTo && !replyTo.deletedAt
                  ? replyTo.content.slice(0, 100)
                  : '',
              unavailable:
                !replyTo || replyTo.deletedAt !== null,
            },
          }
        : {}),
    };
  }
}
