package domain

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ChatRequest struct {
	Messages []ChatMessage `json:"messages"`
	Lang     string        `json:"lang,omitempty"`
}

// internal sidecar payload; mode (public|auth) is set by go gateway, not by clients
type ChatProxyRequest struct {
	Messages []ChatMessage `json:"messages"`
	Mode     string        `json:"mode"`
	Lang     string        `json:"lang,omitempty"`
}
