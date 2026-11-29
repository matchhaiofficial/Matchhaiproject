import { getCounterOfferPendingNotice } from "../../app-shared/(player)/utils/inboxAlerts";

describe("counter-offer pending response notice", () => {
  it("shows individual progress while another captain is outstanding", () => {
    expect(getCounterOfferPendingNotice(1, 2)).toEqual({
      title: "Response recorded",
      message: "Your response has been recorded. Waiting for the other captain to accept the proposed time. 1 of 2 captains have accepted.",
    });
  });

  it("does not claim approval when all captains chose different times", () => {
    expect(getCounterOfferPendingNotice(2, 2)).toEqual({
      title: "Responses recorded",
      message: "The captains selected different proposed times. The schedule has not been approved.",
    });
  });
});
