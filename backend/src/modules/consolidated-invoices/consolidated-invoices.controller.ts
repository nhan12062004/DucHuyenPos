import { Body, Controller, Get, Headers, Param, Post, Put, Query } from '@nestjs/common';
import { decodeActorHeader } from '../../common/actor-header.js';
import { ConsolidatedInvoicesService } from './consolidated-invoices.service.js';
import { CreateConsolidatedInvoiceDto, UpdateConsolidatedInvoiceDto } from './dto/consolidated-invoice.dto.js';
import { PaginationDto } from '../../common/dto/pagination.dto.js';

@Controller('consolidated-invoices')
export class ConsolidatedInvoicesController {
  constructor(private readonly consolidatedInvoicesService: ConsolidatedInvoicesService) {}

  @Get()
  findAll(@Query() query: PaginationDto) {
    return this.consolidatedInvoicesService.findAll(query);
  }

  @Get('eligible')
  findEligible(@Query('customer_id') customerId?: string) {
    return this.consolidatedInvoicesService.findEligible(customerId);
  }

  @Get('by-order/:salesOrderId')
  findByOrder(@Param('salesOrderId') salesOrderId: string) {
    return this.consolidatedInvoicesService.findByOrder(salesOrderId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.consolidatedInvoicesService.findOne(id);
  }

  @Post()
  create(
    @Body() dto: CreateConsolidatedInvoiceDto,
    @Headers('x-actor-id') actorId?: string,
    @Headers('x-actor-name') actorName?: string,
  ) {
    return this.consolidatedInvoicesService.create(dto, { actorId, actorName: decodeActorHeader(actorName) });
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateConsolidatedInvoiceDto,
    @Headers('x-actor-id') actorId?: string,
    @Headers('x-actor-name') actorName?: string,
  ) {
    return this.consolidatedInvoicesService.update(id, dto, { actorId, actorName: decodeActorHeader(actorName) });
  }
}
