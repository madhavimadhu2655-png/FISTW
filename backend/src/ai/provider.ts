export interface ModerationResult {
  flagged: boolean;
  reason?: string;
  categories: string[];
}

export interface AIProvider {
  /** Screens content before it's published. Fast + cheap — runs on every post. */
  moderate(text: string): Promise<ModerationResult>;

  /** Returns 2-3 short caption/rewrite suggestions for a draft post. */
  suggestCaptions(draft: string): Promise<string[]>;

  /** Returns 2-3 short reply suggestions given the last message in a thread. */
  suggestReplies(lastMessage: string): Promise<string[]>;

  /** Ranks a candidate set of posts for a given viewer, most relevant first. */
  rankFeed(viewerId: string, posts: RankablePost[]): Promise<string[]>; // returns post IDs in ranked order
}

export interface RankablePost {
  id: string;
  authorId: string;
  content: string;
  likeCount: number;
  createdAt: Date;
  likedByMe: boolean;
}
