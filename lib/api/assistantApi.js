import { baseApi } from "./baseApi";

const GUEST_ID_KEY = "awaown_assistant_guest_id";

// Lets the backend tell one anonymous visitor's daily question count apart
// from another's without requiring login - an IP alone would lock out a
// whole shared office/cafe network at once.
function getOrCreateGuestId() {
  if (typeof window === "undefined") return undefined;
  try {
    let id = localStorage.getItem(GUEST_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(GUEST_ID_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

export const assistantApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    sendAssistantMessage: build.mutation({
      query: (message) => ({
        url: "/assistant/message",
        method: "POST",
        body: { message, channel: "web" },
        headers: { "x-guest-id": getOrCreateGuestId() },
      }),
    }),
  }),
  overrideExisting: false,
});

export const { useSendAssistantMessageMutation } = assistantApi;
