import { DirectChatGateway } from './direct-chat.gateway';

describe('DirectChatGateway', () => {
  const gateway = new DirectChatGateway();
  const rooms = { to: jest.fn().mockReturnThis(), emit: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(gateway, { server: rooms });
  });

  it('publishes a new message to both participants’ user rooms', () => {
    const message = {
      id: 'message-1',
      conversationId: 'conversation-1',
      senderId: 'sender',
      content: 'Hello',
      createdAt: new Date('2026-11-01T00:00:00Z'),
    };

    gateway.emitMessageCreated('sender', 'recipient', message);

    expect(rooms.to.mock.calls).toEqual([['user:sender'], ['user:recipient']]);
    expect(rooms.emit).toHaveBeenCalledTimes(1);
    expect(rooms.emit).toHaveBeenCalledWith('direct-message.created', message);
  });

  it('publishes a read update only to the reader’s sessions', () => {
    gateway.emitReadUpdated('reader');

    expect(rooms.to.mock.calls).toEqual([['user:reader']]);
    expect(rooms.emit).toHaveBeenCalledWith('direct-chat.read');
  });
});
