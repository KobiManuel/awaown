import { baseApi } from "./baseApi";

export const assistantApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    sendAssistantMessage: build.mutation({
      query: (message) => ({
        url: "/assistant/message",
        method: "POST",
        body: { message },
      }),
    }),
  }),
  overrideExisting: false,
});

export const { useSendAssistantMessageMutation } = assistantApi;
