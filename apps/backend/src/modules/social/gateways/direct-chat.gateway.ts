import {
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';

import { DirectMessageResponseDto } from '../dto/direct-message-response.dto';

@WebSocketGateway()
export class DirectChatGateway {
  @WebSocketServer()
  private server!: Server;

  emitMessageCreated(
    userAId: string,
    userBId: string,
    message: DirectMessageResponseDto,
  ): void {
    this.server
      .to(`user:${userAId}`)
      .to(`user:${userBId}`)
      .emit('direct-message.created', message);
  }

  emitReadUpdated(userId: string): void {
    this.server
      .to(`user:${userId}`)
      .emit('direct-chat.read');
  }
}
