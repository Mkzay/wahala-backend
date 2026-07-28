export interface AuthUser {
  id: string
  username: string
  email: string
}

export interface JWTPayload {
  sub: string
  username: string
  iat: number
  exp: number
}

export interface AuthResult {
  user: AuthUser
  accessToken: string
  refreshToken: string
}

export interface Profile {
  id: string
  username: string
  email: string
  overallLevel: number
  totalXp: number
  coins: number
  title: string
  createdAt: string
}

export interface PublicProfile {
  id: string
  username: string
  title: string
  overallLevel: number
}
