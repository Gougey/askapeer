import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { AppAccessGuard } from '../../auth/app-access.guard';
import { JwtAuthGuard, type AuthedMember } from '../../auth/jwt-auth.guard';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { PushService } from './push.service';

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export class SubscribeDto {
  @IsString()
  @MaxLength(1000)
  endpoint!: string;

  @Matches(BASE64URL)
  @MaxLength(120)
  p256dh!: string;

  @Matches(BASE64URL)
  @MaxLength(60)
  auth!: string;
}

/** A member's own phones. The handle always comes from the session, never from the request. */
@Controller('push/subscriptions')
@UseGuards(JwtAuthGuard, AppAccessGuard, RateLimitGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Put()
  subscribe(@Req() req: Request & { member: AuthedMember }, @Body() dto: SubscribeDto) {
    return this.push.subscribe(req.member.handleId!, {
      endpoint: dto.endpoint,
      p256dh: dto.p256dh,
      auth: dto.auth,
    });
  }

  @Get(':id')
  async status(
    @Req() req: Request & { member: AuthedMember },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return { subscribed: await this.push.isSubscribed(req.member.handleId!, id) };
  }

  @Delete(':id')
  @HttpCode(204)
  unsubscribe(
    @Req() req: Request & { member: AuthedMember },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.push.unsubscribe(req.member.handleId!, id);
  }

  @RateLimit({ windowSeconds: 900, limits: { handle: 10 } })
  @Post(':id/test')
  @HttpCode(200)
  async test(
    @Req() req: Request & { member: AuthedMember },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return { sent: (await this.push.test(req.member.handleId!, id)) > 0 };
  }
}
