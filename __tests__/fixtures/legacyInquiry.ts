// Synthetic transport evidence for local tests only; no provider operation.
export function syntheticLegacyInquiryEvidence(orderRefNum: string, amount: number, receiptId: string) {
  return { rest: { inquiry: { httpStatus: 200, ok: true, response: {
    responseCode: "0000", responseDesc: "SUCCESS", transactionStatus: "SUCCESS", paymentMode: "MA",
    orderRefNumber: orderRefNum, amount, currency: "PKR", transactionId: receiptId,
  } } } };
}
