import { jest } from '@jest/globals';
import { MailService } from './mail.service';

describe('MailService (Resend HTTP)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('skips sending gracefully when RESEND_API_KEY is missing', async () => {
    delete process.env.RESEND_API_KEY;
    const service = new MailService();
    const sent = await service.enviarConfirmacionIngreso({
      destinatario: 'vecino@coquimbo.cl',
      codigoSeguimiento: 'CQ-2026-0999',
      categoria: 'Aseo',
      sector: 'Coquimbo Centro',
      descripcion: 'Microbasural en esquina principal.',
    });
    expect(sent).toBe(false);
  });

  it('posts to Resend HTTP API when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_123';
    process.env.MAIL_FROM = 'Municipalidad <onboarding@resend.dev>';
    process.env.PUBLIC_APP_URL = 'https://rimc-coquimbo.vercel.app';

    const mockFetch = jest.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'email_123' }),
    } as Response);
    global.fetch = mockFetch;

    const service = new MailService();
    const sent = await service.enviarNotificacionCierre({
      destinatario: 'vecino@coquimbo.cl',
      codigoSeguimiento: 'CQ-2026-0999',
      categoria: 'Aseo',
      sector: 'Coquimbo Centro',
      cuadrilla: 'ASEO-01',
      comentarioCierre: 'Retiro completo de microbasural y limpieza del sector.',
    });

    expect(sent).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options?.method).toBe('POST');
    const body = JSON.parse(String(options?.body));
    expect(body.to).toEqual(['vecino@coquimbo.cl']);
    expect(body.subject).toContain('CQ-2026-0999');
    expect(body.html).toContain('ASEO-01');
    expect(body.html).toContain('https://rimc-coquimbo.vercel.app');
  });
});
