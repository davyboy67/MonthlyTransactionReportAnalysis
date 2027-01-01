import { sendPasswordResetEmail, sendReportEmail } from '../src/services/EmailService';

const mockSend = jest.fn();

jest.mock('@aws-sdk/client-sesv2', () => ({
  SESv2Client: jest.fn().mockImplementation(() => ({
    send: (command: unknown) => mockSend(command),
  })),
  SendEmailCommand: jest.fn().mockImplementation(input => ({ input })),
}));

const SENDER_ADDRESS = 'noreply@example.com';

describe('EmailService', () => {
  const ORIGINAL_SENDER_ADDRESS = process.env.SENDER_ADDRESS;

  beforeEach(() => {
    process.env.SENDER_ADDRESS = SENDER_ADDRESS;
    mockSend.mockReset().mockResolvedValue({ MessageId: 'message-id' });
  });

  afterAll(() => {
    process.env.SENDER_ADDRESS = ORIGINAL_SENDER_ADDRESS;
  });

  it("should give SES the bare sender address, which is all the Lambda role's IAM condition matches", async () => {
    await sendPasswordResetEmail('sam@example.com', 'Sam', 'http://localhost:5173/?reset=token');

    const { input } = mockSend.mock.calls[0][0];
    expect(input.FromEmailAddress).toBe(SENDER_ADDRESS);
    expect(Buffer.from(input.Content.Raw.Data).toString()).toContain(
      `From: Transaction Report <${SENDER_ADDRESS}>`
    );
  });

  it('should escape the first name in the report email', async () => {
    await sendReportEmail('sam@example.com', '<b>Sam</b>', 8, 2026, Buffer.from('%PDF'));

    const { input } = mockSend.mock.calls[0][0];
    const unwrapped = Buffer.from(input.Content.Raw.Data).toString().replace(/=\r?\n/g, '');
    expect(unwrapped).toContain('Hi &lt;b&gt;Sam&lt;/b&gt;,');
  });

  it('should send nothing when SENDER_ADDRESS is not configured', async () => {
    delete process.env.SENDER_ADDRESS;

    await expect(
      sendPasswordResetEmail('sam@example.com', 'Sam', 'http://localhost:5173/?reset=token')
    ).rejects.toThrow('SENDER_ADDRESS is not configured');

    expect(mockSend).not.toHaveBeenCalled();
  });
});
