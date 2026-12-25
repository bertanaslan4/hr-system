import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/auth.guard.js';
import { AppService } from './app.service.js';

@Public()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  health(): { status: string; time: string } {
    return this.appService.health();
  }
}
