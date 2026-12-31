import { z } from 'zod'

type MonthlyReportMessage = {
  to: string
  subject: string
  text: string
  attachments: { filename: string; contentType: string; content: Buffer }[]
}

export type MonthlyReportDelivery = 'accepted' | 'rejected' | 'unknown'
export type SendMonthlyReport = (message: MonthlyReportMessage) => Promise<MonthlyReportDelivery>

const cloudflareResponse = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ message: z.string() })).optional(),
  result: z.object({
    delivered: z.array(z.string()),
    queued: z.array(z.string()),
    permanent_bounces: z.array(z.string()),
    suppressed_recipients: z.array(z.string()),
  }).nullish(),
})

export function cloudflareReportSender(accountId: string, apiToken: string): SendMonthlyReport {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`
  return async message => {
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(45_000),
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: { address: 'noreply@marro-import.app', name: 'Marro Import' },
        to: [message.to],
        subject: message.subject,
        text: message.text,
        attachments: message.attachments.map(attachment => ({
          filename: attachment.filename,
          type: attachment.contentType,
          disposition: 'attachment',
          content: attachment.content.toString('base64'),
        })),
      }),
    }).catch(() => null)
    if (!response) return 'unknown'

    const parsed = cloudflareResponse.safeParse(await response.json().catch(() => null))
    if (parsed.success && parsed.data.success && response.ok && parsed.data.result) {
      const { delivered, queued, permanent_bounces, suppressed_recipients } = parsed.data.result
      if (delivered.length || queued.length) return 'accepted'
      if (permanent_bounces.length || suppressed_recipients.length) return 'rejected'
      return 'unknown'
    }

    if ([400, 401, 403, 409, 429].includes(response.status) ||
        ([500, 503].includes(response.status) && parsed.success && !parsed.data.success)) {
      const errorMessages = parsed.success ? parsed.data.errors?.map(error => error.message) : []
      if (errorMessages?.some(code => code === 'email.sending.error.email.recipient_suppressed' ||
          code === 'email.sending.error.email.recipient_plan_restricted')) return 'rejected'
      // Estas respuestas confirman que el mensaje no fue enviado.
      throw new Error(`Cloudflare Email Sending rechazó la solicitud (HTTP ${response.status}).`)
    }
    return 'unknown'
  }
}
