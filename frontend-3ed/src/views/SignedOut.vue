<script setup lang="ts">
import { ref } from 'vue'
import { errorText } from '@/api'
import { getToken } from '@/authToken'
import { loadSession, localAccounts, sessionError, sessionState, signInLocally, signInUrl, signOut } from '@/session'

const hasToken = () => !!getToken()
const registering = ref(false)
const username = ref('')
const email = ref('')
const password = ref('')
const submitting = ref(false)
const formError = ref('')

function switchMode() {
  registering.value = !registering.value
  formError.value = ''
}

async function submit() {
  if (submitting.value) return
  submitting.value = true
  formError.value = ''
  try {
    await signInLocally(email.value, password.value, registering.value ? username.value : undefined)
    password.value = ''
  } catch (e) {
    formError.value = errorText(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <header>
    <h1>Arkham Horror 3e</h1>
  </header>
  <div class="screen signed-out">
    <template v-if="sessionState === 'error'">
      <h2>Can't reach the server</h2>
      <p class="sub err">{{ sessionError }}</p>
      <button class="primary" @click="loadSession">Try again</button>
    </template>
    <template v-else-if="localAccounts === null">
      <p class="waiting">Loading sign-in options…</p>
    </template>
    <template v-else-if="localAccounts">
      <h2>{{ registering ? 'Create a local account' : 'Sign in to play' }}</h2>
      <form class="local-auth" @submit.prevent="submit">
        <label v-if="registering">
          Username
          <input v-model.trim="username" name="username" autocomplete="nickname" maxlength="100" required />
        </label>
        <label>
          Email
          <input v-model.trim="email" name="email" type="email" autocomplete="email" maxlength="254" required />
        </label>
        <label>
          Password
          <input v-model="password" name="password" type="password"
            :autocomplete="registering ? 'new-password' : 'current-password'" maxlength="1024" required />
        </label>
        <p v-if="formError" class="err" role="alert">{{ formError }}</p>
        <div class="auth-buttons">
          <button type="submit" class="primary" :disabled="submitting">
            {{ submitting ? 'Please wait…' : registering ? 'Create account' : 'Sign in' }}
          </button>
          <button type="button" :disabled="submitting" @click="switchMode">
            {{ registering ? 'Use an existing account' : 'Create an account' }}
          </button>
        </div>
      </form>
    </template>
    <template v-else>
      <h2>Sign in to play</h2>
      <p class="sub">Third edition games use your arkhamhorror.app account. Sign in on the main site, then come back here.</p>
      <a class="sign-in" :href="signInUrl"><span class="button-like primary">Sign in on arkhamhorror.app</span></a>
    </template>
    <p v-if="hasToken()" class="sub">
      Signed in as someone else, or stuck? <button @click="signOut">Sign out</button>
    </p>
  </div>
</template>

<style scoped>
.local-auth {
  display: grid;
  gap: 12px;
  max-width: 26rem;
}

.local-auth label {
  display: grid;
  gap: 4px;
}

.local-auth input {
  width: 100%;
}

.auth-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
