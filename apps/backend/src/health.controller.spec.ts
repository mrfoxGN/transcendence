import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns the backend liveness response', () => {
    expect(new HealthController().check()).toEqual({
      status: 'ok',
      service: 'backend',
    });
  });
});
