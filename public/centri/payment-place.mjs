// Il punto di incasso è solo un'indicazione per il cliente. Non abilita pagamenti online.
export const paymentPlaces=Object.freeze({
  center:"al centro", office:"in segreteria", reception:"alla reception", bar:"al bar"
});

export const validPaymentPlace=value=>typeof value==="string"&&Object.hasOwn(paymentPlaces,value);

// Il centro completo ha settings, il catalogo e la conferma contengono solo il codice.
export function paymentPlace(source){
  const value=source?.settings?.paymentPlace??source?.paymentPlace;
  if(validPaymentPlace(value))return value;
  return (source?.centerId??source?.id)==="comun-nuovo"?"bar":"center";
}

export const paymentLabel=source=>paymentPlaces[paymentPlace(source)];
