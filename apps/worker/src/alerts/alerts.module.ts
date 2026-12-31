import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AlertService } from './alert.service';

@Module({
  imports: [DatabaseModule],
  providers: [AlertService],
  exports: [AlertService],
})
export class AlertsModule {}
