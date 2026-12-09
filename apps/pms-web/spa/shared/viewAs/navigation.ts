// Where view-as leaves the page: a full page load, never a router navigation. The signed-in shell reads the session
// once per page load and keeps everything it read, so starting, ending or running out of a viewing must start the app
// again, or the shell would show one person's name over another's data. Tests replace `go`.
export const viewAsNavigation = {
  go(path: string): void {
    window.location.assign(path);
  },
};
