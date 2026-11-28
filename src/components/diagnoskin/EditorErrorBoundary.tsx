import { Alert, Button, Code, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { Component, type ReactNode } from 'react';

/** Une erreur dans l'éditeur affiche son message (au lieu d'un écran blanc) et permet de recharger. */
export class EditorErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[éditeur de questionnaire]', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />} title="L’éditeur a rencontré une erreur">
        <Stack gap="sm">
          <Text size="sm">Les modifications non enregistrées sont perdues. Copiez ce message si le problème se reproduit :</Text>
          <Code block>{this.state.error.message}</Code>
          <Button w="fit-content" onClick={() => window.location.reload()}>
            Recharger la page
          </Button>
        </Stack>
      </Alert>
    );
  }
}
