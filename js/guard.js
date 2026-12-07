// Staff-only pages include this in <head>. If the staff login is missing, send them to login.html.
// NOTE: this is a convenience gate, not real security. Anyone can open the pages directly
// if they read the source. For real protection, use Firebase Authentication plus database rules.
if (!sessionStorage.getItem('staffAuth')) {
    location.replace('login.html');
}
