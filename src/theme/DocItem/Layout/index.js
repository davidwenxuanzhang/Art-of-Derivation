// Adds the phone bar to every notes page. Hidden on desktop.
import React from 'react';
import Layout from '@theme-original/DocItem/Layout';
import PageBar from '@site/src/components/PhoneNav/PageBar';

export default function DocItemLayout(props) {
  return (
    <>
      <Layout {...props} />
      <PageBar />
    </>
  );
}
