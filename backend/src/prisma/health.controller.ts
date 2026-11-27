import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../common/auth/public.decorator';
import { PrismaService } from './prisma.service';

class HealthView {
  @ApiProperty({ example: 'ok' })
  status!: string;

  @ApiProperty({ example: 'up', description: 'Kết nối PostgreSQL' })
  db!: string;
}

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Kiểm tra server và kết nối DB' })
  @ApiOkResponse({ type: HealthView })
  async check(): Promise<HealthView> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', db: 'up' };
  }
}
