// What the response form's footer was the last time one loaded in this session: stepped (Previous, Next and the send in fixed slots) or
// one part (the send alone, for a request of four questions or fewer). The loading state draws the footer it expects, so the buttons and
// the hint are where they will be when the request arrives. The request's questions are not known before it is read, and the workspace's
// default set (six) comes a part at a time, so the first drawer of a session expects steps.
let stepped = true;

export const expectsSteps = (): boolean => stepped;
export const rememberSteps = (next: boolean): void => {
  stepped = next;
};
