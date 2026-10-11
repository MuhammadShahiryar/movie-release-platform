import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseService } from './database/database.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: DatabaseService,
          useValue: { ping: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('health', () => {
    it('returns liveness without leaking configuration', () => {
      expect(appController.getLiveness()).toEqual({ status: 'ok' });
    });

    it('returns process and database readiness', async () => {
      await expect(appController.getReadiness()).resolves.toEqual({
        status: 'ok',
        checks: { process: 'ok', database: 'ok' },
      });
    });
  });
});
