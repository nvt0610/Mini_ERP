import { resource } from '@/api/resource'
import type { ListQuery, S } from '@/api/types'

export const users = resource<S['UserView'], ListQuery<'/api/users'>, S['CreateUserDto'], S['UpdateUserDto']>('/api/users', {
  key: 'users',
})
