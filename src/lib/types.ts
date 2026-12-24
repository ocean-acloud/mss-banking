export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  accountNumber: string;
  balance: number;
  avatarColor: string;
  titleBadge: string;
  createdAt: string;
}

export interface DirectoryUser {
  id: string;
  email: string;
  displayName: string;
  accountNumber: string;
  avatarColor: string;
  titleBadge: string;
}

export type TransactionType =
  | "WELCOME"
  | "TRANSFER"
  | "CASH_WITHDRAW"
  | "CASH_DEPOSIT"
  | "FAUCET_TOPUP"
  | "DAILY_CHECKIN"
  | "PENDING_SEND"
  | "PENDING_CLAIM"
  | "PENDING_REFUND";

export type TransactionStatus = "COMPLETED" | "PENDING" | "CANCELLED";

export interface TransactionRecord {
  id: number;
  txCode: string;
  type: TransactionType;
  status: TransactionStatus;
  direction: "IN" | "OUT";
  fromUserId: string | null;
  fromName: string | null;
  fromAccount: string | null;
  toUserId: string | null;
  toName: string | null;
  toAccount: string | null;
  recipientEmailHint: string | null;
  amount: number;
  balanceAfter: number | null;
  message: string;
  emailSentTo: string | null;
  webhookStatus: string | null;
  createdAt: string;
}

export interface PendingTransferRecord {
  id: number;
  txCode: string;
  toEmail: string;
  amount: number;
  message: string;
  status: "PENDING" | "CLAIMED" | "CANCELLED";
  createdAt: string;
}

export interface BanknoteRecord {
  id: number;
  serial: string;
  amount: number;
  issuerUserId: string;
  issuerName: string;
  status: "UNREDEEMED" | "REDEEMED";
  redeemedByUserId: string | null;
  redeemedByName: string | null;
  issuedAt: string;
  redeemedAt: string | null;
}

export interface WebhookLogRecord {
  id: number;
  txCode: string;
  toEmail: string;
  statusCode: number | null;
  success: boolean;
  responseBody: string;
  createdAt: string;
}
