/* Monitor WP RCD — botones "Copiar" de la pantalla de administración. */
( function () {
	'use strict';

	var labels = window.rcdMonitor || { copied: 'Copiado', copy: 'Copiar' };

	function fallbackCopy( text ) {
		var area = document.createElement( 'textarea' );
		area.value = text;
		area.setAttribute( 'readonly', '' );
		area.style.position = 'absolute';
		area.style.left = '-9999px';
		document.body.appendChild( area );
		area.select();
		try {
			document.execCommand( 'copy' );
		} finally {
			document.body.removeChild( area );
		}
		return Promise.resolve();
	}

	document.addEventListener( 'click', function ( event ) {
		var button = event.target.closest ? event.target.closest( '.rcdm-copy' ) : null;
		if ( ! button ) {
			return;
		}
		var target = document.getElementById( button.getAttribute( 'data-target' ) );
		if ( ! target ) {
			return;
		}
		var text = target.textContent || '';
		var copy = navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText( text ) : fallbackCopy( text );
		copy.then( function () {
			button.textContent = labels.copied;
			window.setTimeout( function () {
				button.textContent = labels.copy;
			}, 1800 );
		} );
	} );
} )();
