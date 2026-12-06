package usecase

import (
	"strings"
	"unicode/utf8"
)

const (
	reviewNoteMinRunes    = 5
	reviewNoteMaxRunes    = 500
	reviewNoteNotifyRunes = 120
)

// normalizeReviewNote enforces a reason only on reject; approve always stores NULL.
func normalizeReviewNote(rejecting bool, note *string) (*string, map[string]string) {
	if !rejecting {
		return nil, nil
	}
	trimmed := ""
	if note != nil {
		trimmed = strings.TrimSpace(*note)
	}
	count := utf8.RuneCountInString(trimmed)
	switch {
	case count == 0:
		return nil, map[string]string{"review_note": "required when rejecting"}
	case count < reviewNoteMinRunes:
		return nil, map[string]string{"review_note": "must be at least 5 characters"}
	case count > reviewNoteMaxRunes:
		return nil, map[string]string{"review_note": "must be at most 500 characters"}
	}
	return &trimmed, nil
}

// reviewNoteForNotification keeps notifications short; the full text stays on the record.
func reviewNoteForNotification(note *string) string {
	if note == nil {
		return ""
	}
	text := strings.Join(strings.Fields(*note), " ")
	if utf8.RuneCountInString(text) > reviewNoteNotifyRunes {
		text = truncateRunes(text, reviewNoteNotifyRunes) + "..."
	}
	return " Reason: " + text
}
