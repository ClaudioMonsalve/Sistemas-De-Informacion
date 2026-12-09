import { Injectable, Logger } from '@nestjs/common';

export interface CorreoIngresoPayload {
  destinatario: string;
  codigoSeguimiento: string;
  categoria: string;
  sector: string;
  descripcion: string;
}

export interface CorreoCierrePayload {
  destinatario: string;
  codigoSeguimiento: string;
  categoria: string;
  sector: string;
  cuadrilla?: string | null;
  comentarioCierre?: string | null;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resendEndpoint = 'https://api.resend.com/emails';

  private escapeHtml(value: string): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private getPortalUrl(): string {
    return (process.env.PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  }

  private getFromAddress(): string {
    return (
      (process.env.MAIL_FROM || '').trim() ||
      'Municipalidad de Coquimbo <onboarding@resend.dev>'
    );
  }

  private async enviarViaResend(
    to: string,
    subject: string,
    html: string,
  ): Promise<boolean> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const destinatario = (to || '').trim();

    if (!destinatario) {
      return false;
    }

    if (!apiKey) {
      this.logger.warn(
        `RESEND_API_KEY no configurada. Se omitió el envío de "${subject}" a ${destinatario}.`,
      );
      return false;
    }

    try {
      const response = await fetch(this.resendEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.getFromAddress(),
          to: [destinatario],
          subject,
          html,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        this.logger.warn(
          `Resend respondió HTTP ${response.status} enviando a ${destinatario}: ${body}`,
        );
        return false;
      }

      const data = (await response.json().catch(() => null)) as {
        id?: string;
      } | null;
      this.logger.log(
        `Correo "${subject}" enviado a ${destinatario} (id=${data?.id ?? 'ok'}).`,
      );
      return true;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Error de red al enviar correo vía Resend a ${destinatario}: ${msg}`,
      );
      return false;
    }
  }

  async enviarConfirmacionIngreso(
    payload: CorreoIngresoPayload,
  ): Promise<boolean> {
    const portalUrl = this.getPortalUrl();
    const codigo = this.escapeHtml(payload.codigoSeguimiento);
    const categoria = this.escapeHtml(payload.categoria);
    const sector = this.escapeHtml(payload.sector);
    const descripcion = this.escapeHtml(payload.descripcion);

    const botonSeguimiento = portalUrl
      ? `<p style="margin:24px 0 0;"><a href="${this.escapeHtml(portalUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;font-size:14px;">Consultar seguimiento en línea</a></p>`
      : '';

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;background:#f1f5f9;padding:24px;color:#1e293b;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:#0c2340;color:#ffffff;padding:20px 24px;">
            <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#34d399;font-weight:700;">Dirección de Aseo y Ornato</p>
            <h1 style="margin:6px 0 0;font-size:18px;">Ilustre Municipalidad de Coquimbo</h1>
          </div>
          <div style="padding:24px;font-size:14px;line-height:1.6;">
            <p style="margin:0 0 12px;">Estimado(a) vecino(a):</p>
            <p style="margin:0 0 16px;">Hemos recibido correctamente tu reporte urbano. Guarda tu código de seguimiento para consultar el avance en cualquier momento:</p>
            <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:14px 18px;text-align:center;margin:0 0 18px;">
              <span style="display:block;font-size:11px;color:#065f46;text-transform:uppercase;font-weight:700;">Código de seguimiento</span>
              <strong style="font-family:monospace;font-size:22px;color:#0c2340;letter-spacing:0.04em;">${codigo}</strong>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:10px;">
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;width:110px;">Categoría</td><td style="padding:8px 12px;color:#0f172a;font-weight:600;">${categoria}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Ubicación</td><td style="padding:8px 12px;color:#0f172a;">${sector}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;vertical-align:top;">Detalle</td><td style="padding:8px 12px;color:#334155;">${descripcion}</td></tr>
            </table>
            ${botonSeguimiento}
            <p style="margin:24px 0 0;font-size:12px;color:#64748b;">Te notificaremos nuevamente por correo cuando la incidencia sea resuelta y validada.</p>
          </div>
        </div>
      </div>
    `;

    return this.enviarViaResend(
      payload.destinatario,
      `Reporte recibido · ${payload.codigoSeguimiento} · Municipalidad de Coquimbo`,
      html,
    );
  }

  async enviarNotificacionCierre(
    payload: CorreoCierrePayload,
  ): Promise<boolean> {
    const portalUrl = this.getPortalUrl();
    const codigo = this.escapeHtml(payload.codigoSeguimiento);
    const categoria = this.escapeHtml(payload.categoria);
    const sector = this.escapeHtml(payload.sector);
    const cuadrilla = this.escapeHtml(
      payload.cuadrilla || 'Cuadrilla Municipal',
    );
    const comentario = this.escapeHtml(
      payload.comentarioCierre ||
        'Trabajo finalizado y validado por Coordinación de Obras.',
    );

    const botonSeguimiento = portalUrl
      ? `<p style="margin:24px 0 0;"><a href="${this.escapeHtml(portalUrl)}" style="display:inline-block;background:#0c2340;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;font-size:14px;">Ver evidencia fotográfica de cierre</a></p>`
      : '';

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;background:#f1f5f9;padding:24px;color:#1e293b;">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:#0c2340;color:#ffffff;padding:20px 24px;">
            <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#34d399;font-weight:700;">Resolución Validada</p>
            <h1 style="margin:6px 0 0;font-size:18px;">Tu incidencia ${codigo} ha sido cerrada</h1>
          </div>
          <div style="padding:24px;font-size:14px;line-height:1.6;">
            <p style="margin:0 0 12px;">Estimado(a) vecino(a):</p>
            <p style="margin:0 0 16px;">Te informamos que la incidencia reportada en <strong>${sector}</strong> fue atendida en terreno y su cierre ha sido validado con respaldo fotográfico.</p>
            <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:14px 16px;margin:0 0 18px;">
              <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#065f46;text-transform:uppercase;">Informe técnico de resolución</p>
              <p style="margin:0;color:#064e3b;font-size:13px;">${comentario}</p>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:10px;">
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;width:110px;">Código</td><td style="padding:8px 12px;font-family:monospace;font-weight:700;color:#0c2340;">${codigo}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Categoría</td><td style="padding:8px 12px;color:#0f172a;">${categoria}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;font-weight:600;">Cuadrilla</td><td style="padding:8px 12px;color:#0f172a;font-weight:600;">${cuadrilla}</td></tr>
            </table>
            ${botonSeguimiento}
            <p style="margin:24px 0 0;font-size:12px;color:#64748b;">Gracias por colaborar con el cuidado de la comuna de Coquimbo.</p>
          </div>
        </div>
      </div>
    `;

    return this.enviarViaResend(
      payload.destinatario,
      `Incidencia resuelta · ${payload.codigoSeguimiento} · Municipalidad de Coquimbo`,
      html,
    );
  }
}
