import {
  ArgumentsHost,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { ErrorAlertsFilter } from './error-alerts.filter';

describe('ErrorAlertsFilter', () => {
  const host = (type = 'http') =>
    ({
      getType: () => type,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          originalUrl: '/api/v1/dashboard',
          id: 7,
        }),
      }),
    }) as unknown as ArgumentsHost;

  let alerts: { report: jest.Mock };
  let filter: ErrorAlertsFilter;
  let baseCatch: jest.SpyInstance;

  beforeEach(() => {
    alerts = { report: jest.fn().mockResolvedValue(true) };
    filter = new ErrorAlertsFilter(alerts as never);
    baseCatch = jest
      .spyOn(BaseExceptionFilter.prototype, 'catch')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('signale une erreur inattendue (500) et garde la réponse par défaut', () => {
    const error = new Error('boom');
    filter.catch(error, host());
    expect(alerts.report).toHaveBeenCalledWith({
      error,
      statusCode: 500,
      method: 'GET',
      path: '/api/v1/dashboard',
      requestId: '7',
    });
    expect(baseCatch).toHaveBeenCalled();
  });

  it('signale une HttpException 503', () => {
    filter.catch(new HttpException('indisponible', 503), host());
    expect(alerts.report).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 503 }),
    );
  });

  it("ne signale pas une erreur de l'utilisateur (404)", () => {
    filter.catch(new NotFoundException(), host());
    expect(alerts.report).not.toHaveBeenCalled();
    expect(baseCatch).toHaveBeenCalled();
  });

  it("ignore ce qui n'est pas une requête HTTP", () => {
    filter.catch(new Error('ws'), host('ws'));
    expect(alerts.report).not.toHaveBeenCalled();
  });
});
