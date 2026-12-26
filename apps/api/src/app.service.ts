import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'b-HR API';
  }

  health(): { status: string; time: string } {
    return { status: 'ok', time: new Date().toISOString() };
  }
}
