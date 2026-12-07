package middleware

import (
	"context"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

type peerIPContextKey struct{}

// CapturePeerIP records the raw TCP peer RemoteAddr before chi's RealIP rewrites it.
func CapturePeerIP() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), peerIPContextKey{}, r.RemoteAddr)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// ParseTrustedProxies converts IP strings or CIDRs into normalized netip prefixes.
func ParseTrustedProxies(entries []string) ([]netip.Prefix, error) {
	prefixes := make([]netip.Prefix, 0, len(entries))
	for _, raw := range entries {
		entry := strings.TrimSpace(raw)
		if entry == "" {
			continue
		}
		if strings.Contains(entry, "/") {
			p, err := netip.ParsePrefix(entry)
			if err != nil {
				return nil, err
			}
			prefixes = append(prefixes, netip.PrefixFrom(p.Addr().Unmap(), p.Bits()))
			continue
		}
		addr, err := netip.ParseAddr(entry)
		if err != nil {
			return nil, err
		}
		unmapped := addr.Unmap()
		prefixes = append(prefixes, netip.PrefixFrom(unmapped, unmapped.BitLen()))
	}
	return prefixes, nil
}

// ResolveClientIP returns the immediate peer IP, trusting proxy headers only for trusted peers.
func ResolveClientIP(r *http.Request, trustedProxies []netip.Prefix) string {
	rawPeer := r.RemoteAddr
	if captured, ok := r.Context().Value(peerIPContextKey{}).(string); ok && captured != "" {
		rawPeer = captured
	}

	peerAddr, peerValid := parseAddrFromRemote(rawPeer)
	if !peerValid {
		return strings.TrimSpace(rawPeer)
	}

	if !isTrustedIP(peerAddr, trustedProxies) {
		return peerAddr.String()
	}

	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		if resolved, ok := resolveFromXFF(xff, trustedProxies); ok {
			return resolved
		}
	}

	if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
		if addr, err := netip.ParseAddr(xri); err == nil {
			return addr.Unmap().String()
		}
	}

	return peerAddr.String()
}

func resolveFromXFF(xff string, trustedProxies []netip.Prefix) (string, bool) {
	parts := strings.Split(xff, ",")
	var leftmostValid string
	// walk right-to-left so a spoofed leftmost header cannot override the last untrusted hop
	for i := len(parts) - 1; i >= 0; i-- {
		candidate := strings.TrimSpace(parts[i])
		if candidate == "" {
			continue
		}
		addr, err := netip.ParseAddr(candidate)
		if err != nil {
			continue
		}
		unmapped := addr.Unmap()
		leftmostValid = unmapped.String()
		if !isTrustedIP(unmapped, trustedProxies) {
			return unmapped.String(), true
		}
	}
	if leftmostValid != "" {
		return leftmostValid, true
	}
	return "", false
}

func parseAddrFromRemote(remoteAddr string) (netip.Addr, bool) {
	trimmed := strings.TrimSpace(remoteAddr)
	if trimmed == "" {
		return netip.Addr{}, false
	}
	host := trimmed
	if h, _, err := net.SplitHostPort(trimmed); err == nil {
		host = h
	}
	addr, err := netip.ParseAddr(strings.TrimSpace(host))
	if err != nil {
		return netip.Addr{}, false
	}
	return addr.Unmap(), true
}

func isTrustedIP(addr netip.Addr, trustedProxies []netip.Prefix) bool {
	for _, prefix := range trustedProxies {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}
