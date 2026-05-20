import { Test, TestingModule } from '@nestjs/testing';
import { TrustedContactsService } from './trusted-contacts.service';

describe('TrustedContactsService', () => {
  let service: TrustedContactsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TrustedContactsService],
    }).compile();

    service = module.get<TrustedContactsService>(TrustedContactsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
